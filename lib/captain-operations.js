import {customerWalletBalance} from './ride-settlement.js';
import {liveRoadRoute} from './live-road-route.js';
import {randomUUID} from 'node:crypto';

const output=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'private, no-store'}});
const fail=(message,status=422)=>output({error:message},status);
export const dispatchLock=74300819;
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const topics=new Set(['go-online','decline','otp','payment','gps','pass']);
const rideBusy=['accepted','arrived','in_progress'];
const parcelBusy=['accepted','picked_up','in_transit'];

export async function adminAccountList(db,user){
  if(user?.role!=='admin'||user.status!=='active')return fail('Admin sign-in required.',403);
  const {rows}=await db.query(`SELECT a.id,a.name,a.email,a.phone,a.role,a.status,a.suspended_until,a.drive_pass_until,a.drive_pass_requested_at,
      d.requested_at AS deletion_requested_at
    FROM accounts a LEFT JOIN account_deletion_requests d ON d.account_id=a.id AND d.completed_at IS NULL
    WHERE a.role IN ('customer','picker') AND a.deleted_at IS NULL ORDER BY d.requested_at NULLS LAST,lower(a.name),a.id`);
  return output({accounts:rows});
}

export async function adminManage(db,user,body){
  if(user?.role!=='admin'||user.status!=='active')return fail('Admin sign-in required.',403);
  const {id,action,confirmId}=body;
  if(typeof id!=='string')return fail('Invalid ID.');
  const booking=['delete-ride','delete-parcel'].includes(action);
  if(booking?!/^(RD|MP)-[A-F0-9]{16}$/.test(id):!uuid.test(id))return fail('Invalid ID.');
  if((booking||['delete-customer','delete-captain'].includes(action))&&confirmId!==id)return fail('Confirm the exact ID before deleting.');
  const minutes=Number(body.minutes);
  if(action==='suspend'&&(!Number.isInteger(minutes)||minutes<1||minutes>525600))return fail('Choose a duration between 1 minute and 365 days.');
  const client=await db.connect();
  try{
    await client.query('BEGIN');
    await client.query('SELECT pg_advisory_xact_lock($1)',[dispatchLock]);
    const result=booking?await deleteBooking(client,action,id):await manageAccount(client,action,id,minutes);
    await client.query(result.ok?'COMMIT':'ROLLBACK');
    return result;
  }catch(error){await client.query('ROLLBACK');throw error;}
  finally{client.release();}
}

async function deleteBooking(db,action,id){
  const ride=action==='delete-ride';
  const table=ride?'rides':'parcels',service=ride?'rides':'parcel';
  const blocked=ride?['awaiting_payment',...rideBusy]:parcelBusy;
  const {rows:[row]}=await db.query(`SELECT status${ride?',payment_status,archived_at':''} FROM ${table} WHERE id=$1 FOR UPDATE`,[id]);
  if(!row)return fail('Booking not found.',404);
  if(ride&&row.archived_at)return output({ok:true,archived:true});
  if(blocked.includes(row.status))return fail('Finish or cancel the active booking before deleting.',409);
  const {rows:[financial]}=await db.query(`SELECT
    EXISTS(SELECT 1 FROM razorpay_orders WHERE ride_id=$1 AND captured_at IS NULL) AS pending,
    EXISTS(SELECT 1 FROM razorpay_orders WHERE ride_id=$1) OR
    EXISTS(SELECT 1 FROM captain_ledger WHERE reference=$1) AS settled`,[id]);
  if(ride&&row.status==='cancelled'){
    const {rows:[payment]}=await db.query(`SELECT o.amount_paise FROM razorpay_orders o
      WHERE o.ride_id=$1 AND o.purpose='ride_prepaid' AND o.captured_at IS NOT NULL
      AND o.amount_paise>(SELECT COALESCE(sum(f.amount_paise),0) FROM razorpay_refunds f WHERE f.order_id=o.id)`,[id]);
    if(payment)return fail('Process the prepaid ride refund before removing this booking.',409);
  }
  // A cancelled ride can be hidden while preserving the order for a late Razorpay capture.
  if(financial?.pending&&(!ride||row.status!=='cancelled'))return fail('Resolve the pending Razorpay payment before removing this booking.',409);
  if(ride&&(financial?.pending||financial?.settled||row.payment_status==='collected')){
    await db.query('UPDATE rides SET archived_at=now() WHERE id=$1',[id]);
    await db.query('DELETE FROM app_notifications WHERE service=$1 AND booking_id=$2',[service,id]);
    return output({ok:true,archived:true});
  }
  if(financial?.settled)return fail('A booking with a payment or settlement record cannot be deleted.',409);
  await db.query('DELETE FROM app_notifications WHERE service=$1 AND booking_id=$2',[service,id]);
  await db.query('DELETE FROM app_peer_reviews WHERE service=$1 AND booking_id=$2',[service,id]);
  await db.query(`DELETE FROM ${table} WHERE id=$1`,[id]);
  return output({ok:true});
}

async function manageAccount(db,action,id,minutes){
  const {rows:[account]}=await db.query('SELECT role,status,deleted_at FROM accounts WHERE id=$1 FOR UPDATE',[id]);
  if(!account||account.deleted_at)return fail('Account not found.',404);
  const deleting=['delete-customer','delete-captain'].includes(action);
  const customer=account.role==='customer';
  const permitted=deleting
    ?account.role===(action==='delete-customer'?'customer':'picker')
    :account.role==='picker'&&account.status==='active';
  if(!permitted)return fail('Action is unavailable for this account.',409);
  if(action==='delete-captain'){
    const {rows:[pending]}=await db.query('SELECT 1 FROM account_deletion_requests WHERE account_id=$1 AND completed_at IS NULL',[id]);
    if(!pending)return fail('This Captain has no pending deletion request.',409);
  }
  if(action==='activate'){
    await db.query('UPDATE accounts SET suspended_until=NULL WHERE id=$1',[id]);
    return output({ok:true});
  }
  if(action!=='suspend'&&!deleting)return fail('Invalid action.');
  const field=customer?'customer_id':'captain_id';
  const {rows:[busy]}=await db.query(`SELECT
    EXISTS(SELECT 1 FROM rides WHERE ${field}=$1 AND status=ANY($2::text[])) OR
    EXISTS(SELECT 1 FROM parcels WHERE ${field}=$1 AND status=ANY($3::text[]))
    ${customer?'':`OR EXISTS(SELECT 1 FROM ride_offers o JOIN rides r ON r.id=o.ride_id WHERE o.captain_id=$1
      AND o.decision='offered' AND o.expires_at>now() AND r.archived_at IS NULL AND r.status IN ('searching','offered'))`} AS busy`,
    [id,customer?['awaiting_payment','scheduled','searching','offered',...rideBusy]:[...rideBusy,'offered'],customer?['requested','assigned',...parcelBusy]:['assigned',...parcelBusy]]);
  if(busy?.busy)return fail('Finish or cancel the account’s active ride or parcel first.',409);
  if(deleting){
    const {rows:[pending]}=await db.query(`SELECT
      EXISTS(SELECT 1 FROM razorpay_orders WHERE payer_id=$1 AND captured_at IS NULL) AS payment,
      EXISTS(SELECT 1 FROM bookings WHERE ${customer?'customer_id':'picker_id'}=$1 AND status<>'Delivered') AS move,
      EXISTS(SELECT 1 FROM rides WHERE ${field}=$1 AND status='completed' AND payment_status='pending' AND archived_at IS NULL) AS unpaid_ride`,[id]);
    if(pending?.payment||pending?.unpaid_ride)return fail('Resolve pending payments before deleting this account.',409);
    if(pending?.move)return fail('Resolve active moves before deleting this account.',409);
    if(customer&&await customerWalletBalance(db,id)!==0)return fail('Resolve the remaining customer wallet balance first.',409);
    if(!customer){
      const {rows:[ledger]}=await db.query('SELECT COALESCE(sum(amount_paise),0) AS balance FROM captain_ledger WHERE captain_id=$1',[id]);
      const {rows:[payout]}=await db.query("SELECT id FROM captain_payouts WHERE captain_id=$1 AND status IN ('requested','approved')",[id]);
      if(payout)return fail('Resolve the active Captain withdrawal first.',409);
      if(Number(ledger.balance)!==0)return fail('Resolve the remaining Captain settlement balance first.',409);
    }
    await db.query(`UPDATE accounts SET status='disabled',deleted_at=now(),name='Deleted account',email=$2,phone='',city=NULL,password_hash=$3,
      vehicle_no=NULL,vehicle_type=NULL,aadhaar_no=NULL,aadhaar_front=NULL,aadhaar_front_type=NULL,aadhaar_back=NULL,aadhaar_back_type=NULL,
      vehicle_rc=NULL,vehicle_rc_type=NULL,driving_license=NULL,driving_license_type=NULL,live_photo=NULL,live_photo_type=NULL,
      captain_live_check_photo=NULL,captain_live_check_photo_type=NULL,captain_live_check_at=NULL,captain_online=false,
      captain_online_at=NULL,captain_lat=NULL,captain_lng=NULL,captain_location_at=NULL WHERE id=$1`,
      [id,'deleted-'+id+'@example.invalid',randomUUID()]);
    for(const table of ['sessions','native_device_tokens','native_device_role_locks','password_reset_challenges','app_notifications','captain_faq_feedback']){
      await db.query(`DELETE FROM ${table} WHERE ${table==='app_notifications'?'recipient_id':'account_id'}=$1`,[id]);
    }
    await db.query('DELETE FROM captain_bank_accounts WHERE captain_id=$1',[id]);
    await db.query('DELETE FROM captain_payment_profiles WHERE captain_id=$1',[id]);
    await db.query('UPDATE account_deletion_requests SET completed_at=now() WHERE account_id=$1',[id]);
  }else{
    await db.query("UPDATE accounts SET suspended_until=now()+($2::integer*interval '1 minute'),captain_online=false,captain_online_at=NULL,captain_location_at=NULL WHERE id=$1",[id,minutes]);
  }
  return output({ok:true});
}

export async function captainProfile(db,user,body){
  if(user?.role!=='picker'||user.status!=='active')return fail('Captain sign-in required.',403);
  if(body){
    if(body.action==='language'&&['en','hi'].includes(body.language)){
      await db.query('UPDATE accounts SET profile_language=$2 WHERE id=$1',[user.id,body.language]);
    }else if(body.action==='share-ride-photo'&&typeof body.enabled==='boolean'){
      await db.query('UPDATE accounts SET ride_photo_shared=$2 WHERE id=$1',[user.id,body.enabled]);
    }else if(body.action==='feedback'&&topics.has(body.questionId)&&typeof body.helpful==='boolean'){
      await db.query(`INSERT INTO captain_faq_feedback(account_id,question_id,helpful) VALUES($1,$2,$3)
        ON CONFLICT(account_id,question_id) DO UPDATE SET helpful=EXCLUDED.helpful,updated_at=now()`,[user.id,body.questionId,body.helpful]);
    }else return fail('Invalid profile action.');
    return output({ok:true});
  }
  const {rows:[profile]}=await db.query(`SELECT id,name,email,phone,city,vehicle_type,vehicle_no,profile_language,ride_photo_shared,drive_pass_until,drive_pass_requested_at,
    vehicle_rc IS NOT NULL AS "vehicleRc",driving_license IS NOT NULL AS "drivingLicense",
    aadhaar_front IS NOT NULL AS "aadhaarFront",aadhaar_back IS NOT NULL AS "aadhaarBack"
    FROM accounts WHERE id=$1`,[user.id]);
  const {rows:[stats]}=await db.query(`SELECT
    (SELECT count(*)::int FROM rides WHERE captain_id=$1 AND status='completed' AND archived_at IS NULL) AS rides,
    (SELECT count(*)::int FROM parcels WHERE captain_id=$1 AND status='delivered') AS parcels,
    (SELECT round(avg(rating),1) FROM (
      SELECT rating FROM ride_reviews WHERE captain_id=$1 UNION ALL SELECT rating FROM parcel_reviews WHERE captain_id=$1
    ) reviews) AS rating`,[user.id]);
  const {rows:feedback}=await db.query('SELECT question_id,helpful FROM captain_faq_feedback WHERE account_id=$1',[user.id]);
  return output({profile,stats,feedback:Object.fromEntries(feedback.map(item=>[item.question_id,item.helpful]))});
}

export async function liveTripPosition(db,user,request){
  const params=new URL(request.url).searchParams;
  const captain=user?.role==='picker'&&params.get('map')==='1';
  if(user?.status!=='active'||(user.role!=='customer'&&!captain))return fail('Trip sign-in required.',403);
  const id=params.get('id')||'';
  const ride=/^RD-[A-F0-9]{16}$/.test(id),parcel=/^MP-[A-F0-9]{16}$/.test(id);
  if(!ride&&!parcel)return fail('Invalid trip ID.');
  if(captain&&!ride)return fail('Ride tracking is only available for assigned rides.',403);
  const table=ride?'rides':'parcels',stages=ride?rideBusy:parcelBusy;
  if(params.get('map')==='1'){
    const {rows:[trip]}=await db.query(`SELECT t.status,t.pickup_lat,t.pickup_lng,t.drop_lat,t.drop_lng,t.pickup_address,t.drop_address,
      a.captain_lat AS lat,a.captain_lng AS lng,a.captain_location_at AS "updatedAt",a.captain_gps_measured_at AS "capturedAt"
      FROM ${table} t LEFT JOIN accounts a ON a.id=t.captain_id
        AND a.captain_location_at > now()-interval '90 seconds' AND (a.captain_online OR NOT captain_dues_allowed(a.captain_dues_blocked_at,a.captain_dues_due_at))
      WHERE t.id=$1 AND t.${captain?'captain_id':'customer_id'}=$2 AND t.status=ANY($3::text[])`,[id,user.id,stages]);
    if(!trip)return output({point:null,trip:null});
    const location=(lat,lng)=>lat==null||lng==null?null:{lat:Number(lat),lng:Number(lng)};
    const point=location(trip.lat,trip.lng);
    const leg=(ride?trip.status==='in_progress':trip.status!=='accepted')?'drop':'pickup';
    const pickup=location(trip.pickup_lat,trip.pickup_lng);
    const drop=location(trip.drop_lat,trip.drop_lng);
    const pickupLeg=leg==='pickup';
    let road;
    if(params.get('road')==='1'){
      road=point
        ?await liveRoadRoute(id,leg,pickupLeg?trip.pickup_address:trip.drop_address,point,pickupLeg?pickup:drop)
        :await liveRoadRoute(id,'planned',trip.drop_address,null,drop,{address:trip.pickup_address,pin:pickup});
      if(road)road={...road,planned:!point};
    }
    return output({
      ...(road===undefined?{}:{road}),
      point:point?{...point,updatedAt:trip.updatedAt,...(trip.capturedAt&&Number.isFinite(Date.parse(trip.capturedAt))?{measuredAt:Date.parse(trip.capturedAt)}:{})}:null,
      trip:{
        pickup,
        drop,
        leg
      }
    });
  }
  const {rows:[point]}=await db.query(`SELECT a.captain_lat AS lat,a.captain_lng AS lng,a.captain_location_at AS "updatedAt"
    FROM ${table} t JOIN accounts a ON a.id=t.captain_id
    WHERE t.id=$1 AND t.customer_id=$2 AND t.status=ANY($3::text[])
      AND a.captain_location_at > now()-interval '90 seconds' AND (a.captain_online OR NOT captain_dues_allowed(a.captain_dues_blocked_at,a.captain_dues_due_at))`,[id,user.id,stages]);
  return output({point:point?.lat!=null&&point?.lng!=null?point:null});
}
