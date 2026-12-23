import {rideNightQuote,nightPlatformPaise} from '../public/lib/ride-night-fare.js';
import {captainTripEarningsPaise,pickupWaitPaise,pickupWaitRatePaise,prepaidRide,rideAdjustmentDuePaise,rideFullyPaid,totalRidePaise} from '../public/lib/ride-trip-fare.js';
import {rideCaptainPhoto} from './ride-trip-photo.js';
import {quoteChangedDrop} from './ride-drop-change.js';
import {activeCaptainWork,captainDuesBlockedMessage,captainDuesPolicy,expireCaptainDues} from './captain-dues.js';
import {ratingTags} from '../public/lib/rating-feedback.js';
import {sendNativePush} from './native-push.js';
import {bookingCommission,recordCollectedRide,customerWalletBalance,customerWalletEntry,settlePrepaidRide} from './ride-settlement.js';
import {inJaipur} from '../public/lib/jaipur-zone.js';
import {notify} from './app-experience-api.js';
import {validateDropLocation} from './ride-drop-geo.js';
import {randomBytes,randomUUID,createHash,createCipheriv,createDecipheriv,timingSafeEqual} from 'node:crypto';
import {getDb} from './db.js';
import {loadUser,trim,withinLimit} from './auth.js';
import {sendRideCompletionEmails} from './ride-completion-mail.js';
import {rideCancellationFee,canBookTestRide,rideContactStatuses} from './ride-policy.js';

import {planRideOffers} from './ride-broadcast-policy.js';

const reply=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'no-store'}});
const fail=(error,status=422)=>reply({error},status);
const active=(u,...roles)=>u?.status==='active'&&roles.includes(u.role);
const categories=['bike','auto','cab'];
const supportCategories=new Set(['Wrong pickup','Payment issue','Lost item','Trip dispute','Other']);
const activeTrip=['offered','accepted','arrived','in_progress'];
const key=()=>{
  const secret=process.env.PARCEL_CODE_SECRET;
  if(!secret||secret.length<32)throw new Error('PARCEL_CODE_SECRET is not configured.');
  return createHash('sha256').update(secret).digest();
};
const encrypt=code=>{
  const iv=randomBytes(12),c=createCipheriv('aes-256-gcm',key(),iv);
  return Buffer.concat([iv,c.update(code,'utf8'),c.final(),c.getAuthTag()]).toString('base64');
};
const match=(stored,input)=>{
  if(!/^\d{6}$/.test(String(input||'')))return false;
  const bytes=Buffer.from(stored,'base64'),d=createDecipheriv('aes-256-gcm',key(),bytes.subarray(0,12));
  d.setAuthTag(bytes.subarray(-16));
  const original=Buffer.concat([d.update(bytes.subarray(12,-16)),d.final()]);
  const provided=Buffer.from(input);
  return original.length===provided.length&&timingSafeEqual(original,provided);
};
const decrypt=stored=>{
  const bytes=Buffer.from(stored,'base64'),d=createDecipheriv('aes-256-gcm',key(),bytes.subarray(0,12));
  d.setAuthTag(bytes.subarray(-16));
  return Buffer.concat([d.update(bytes.subarray(12,-16)),d.final()]).toString();
};
const finite=(x,min,max)=>{const v=Number(x);return Number.isFinite(v)&&v>=min&&v<=max?v:null;};
const vehicle=v=>categories.includes(v)?v:null;
const sameOrigin=request=>{
  const origin=request.headers.get('origin');
  if(!origin)return false;
  try{
    const source=new URL(origin),target=new URL(request.url);
    const host=process.env.VERCEL==='1'?(request.headers.get('x-forwarded-host')||request.headers.get('host')):target.host;
    return source.host===host&&source.protocol===(process.env.VERCEL==='1'?'https:':target.protocol);
  }catch{return false;}
};
const allowed=()=>process.env.RIDE_BOOKING_ENABLED==='true';
async function settings(db){const {rows:[s]}=await db.query('SELECT * FROM ride_settings WHERE id=1');return s;}
async function event(db,id,user,status,note=''){
  await db.query('INSERT INTO ride_events(id,ride_id,actor_id,status,note) VALUES($1,$2,$3,$4,$5)',[randomUUID(),id,user?.id||null,status,note]);
}
function visibleRide(row,user){
  /* MR_CONTACT_PRIVACY_V2 */
  const customer=user.role==='customer'&&row.customer_id===user.id;
  const connected=rideContactStatuses.includes(row.status);
  return {...row,
    drop_quote:undefined,
    captain_lat:connected&&user.role!=='customer'?row.captain_lat:undefined,
    captain_lng:connected&&user.role!=='customer'?row.captain_lng:undefined,
    captain_location_at:connected?row.captain_location_at:undefined,
    commission:user.role==='customer'?undefined:user.role==='picker'&&row.status==='offered'
      ?bookingCommission(row,row.captain_pass_until):row.commission,
    captain_pass_until:undefined,
    base_commission:user.role==='customer'?undefined:row.base_commission,
    drop_confirmation_id:row.status==='in_progress'&&Date.parse(row.drop_confirmation_expires_at)>Date.now()?row.drop_confirmation_id:null,
    customer_phone:user.role==='picker'&&!connected?null:row.customer_phone,
    captain_phone:user.role==='customer'&&!connected?null:row.captain_phone,
    prepaid_payment_id:user.role==='admin'?row.prepaid_payment_id:undefined,
    prepaid_refund_pending:row.status==='cancelled'&&Boolean(row.prepaid_payment_id)&&Number(row.refunded_paise)<Number(row.fare)*100,
    pickup_code_encrypted:undefined,pickup_code:customer?decrypt(row.pickup_code_encrypted):undefined};
}
// Dispatch is serialized, preventing the same Captain from receiving multiple simultaneous ride offers.
// This runs when a user creates a ride or either app polls; no serverless background worker is implied.
async function dispatch(db,rideId=null){
  const client=await db.connect();
  const changed=[],pushOffers=[];
  try{
    await client.query('BEGIN');
    await client.query('SELECT pg_advisory_xact_lock(74300819)');
    // Expiry is per recipient, not per ride. Withdraw obsolete offers without counting them as declines.
    await client.query(`UPDATE ride_offers o SET decision='withdrawn' FROM rides r
      WHERE o.ride_id=r.id AND o.decision='offered' AND (r.archived_at IS NOT NULL OR r.status NOT IN ('searching','offered'))`);
    await client.query(`UPDATE ride_offers o SET decision='expired' FROM rides r
      WHERE o.ride_id=r.id AND r.status IN ('searching','offered') AND o.decision='offered'
        AND o.expires_at<=clock_timestamp()`);
    // Scheduled rides are activated during an authenticated polling/dispatch request.
    // No background worker is implied. Start matching ten minutes before pickup.
    const {rows:due}=await client.query(`UPDATE rides SET status='searching',updated_at=now()
      WHERE status='scheduled' AND scheduled_at <= now()+interval '10 minutes'
      RETURNING id,customer_id`);
    for(const r of due){
      await event(client,r.id,null,'searching','Scheduled ride now searching for a Captain.');
      await notify(client,[r.customer_id],'rides',r.id,'searching','Scheduled ride search started','Finding a Captain for your scheduled ride.');
      changed.push(r.id);
    }
    const s=await settings(client);
    const {rows:rides}=await client.query(`SELECT id,customer_id,vehicle_type,pickup_lat,pickup_lng,created_at,
      status,search_radius_m,search_slots FROM rides
      WHERE archived_at IS NULL AND status IN ('searching','offered') ${rideId?'AND id=$1':''}
      AND (search_slots=0 OR search_slots>(SELECT count(*) FROM ride_offers o WHERE o.ride_id=rides.id AND o.decision='offered'))
      ORDER BY updated_at,created_at LIMIT 30 FOR UPDATE`,rideId?[rideId]:[]);
    const {rows:captains}=await client.query(`SELECT a.id,a.vehicle_type,a.captain_lat,a.captain_lng FROM accounts a
      WHERE a.role='picker' AND a.status='active' AND (a.suspended_until IS NULL OR a.suspended_until <= now()) AND a.captain_online=true
      AND captain_dues_allowed(a.captain_dues_blocked_at,a.captain_dues_due_at)
      AND (a.captain_online_at > now()-interval '90 seconds' OR
        (a.captain_online_at > now()-interval '5 minutes' AND EXISTS(
          SELECT 1 FROM native_device_tokens d WHERE d.account_id=a.id::text AND d.device_role='picker')))
      AND a.captain_location_at > now()-interval '5 minutes'
      AND a.captain_lat IS NOT NULL AND a.captain_lng IS NOT NULL
      AND a.captain_live_check_at > now()-interval '24 hours'
      AND a.aadhaar_front IS NOT NULL AND a.aadhaar_back IS NOT NULL AND a.vehicle_rc IS NOT NULL AND a.driving_license IS NOT NULL AND a.live_photo IS NOT NULL`);
    const {rows:busy}=await client.query(`SELECT captain_id FROM rides WHERE captain_id IS NOT NULL AND status=ANY($1::text[])
      UNION SELECT captain_id FROM parcels WHERE captain_id IS NOT NULL AND status IN ('assigned','accepted','picked_up','in_transit')
      UNION SELECT o.captain_id FROM ride_offers o JOIN rides r ON r.id=o.ride_id
        WHERE r.status IN ('searching','offered') AND r.archived_at IS NULL AND o.decision='offered' AND o.expires_at>clock_timestamp()`,[activeTrip.filter(x=>x!=='offered')]);
    const busyIds=new Set(busy.map(b=>b.captain_id));
    const {rows:past}=await client.query("SELECT ride_id,captain_id,decision FROM ride_offers WHERE ride_id=ANY($1::text[])",[rides.map(r=>r.id)]);
    const attempts=new Map();
    for(const o of past){if(!attempts.has(o.ride_id))attempts.set(o.ride_id,[]);attempts.get(o.ride_id).push(o);}
    for(const ride of rides){
      const previous=attempts.get(ride.id)||[];
      const {radius,slots,chosen}=planRideOffers(ride,captains,busyIds,previous);
      let expiresAt=null;
      if(chosen.length){
        const {rows:[expires]}=await client.query("SELECT clock_timestamp()+($1::int*interval '1 second') AS expires_at",[s.offer_seconds]);
        expiresAt=expires.expires_at;
        const ids=chosen.map(c=>c.id);
        await client.query(`INSERT INTO ride_offers(ride_id,captain_id,expires_at)
          SELECT $1,unnest($2::uuid[]),$3::timestamptz ON CONFLICT DO NOTHING`,[ride.id,ids,expiresAt]);
        await event(client,ride.id,null,'offered',`Request offered to ${ids.length} nearby ${ride.vehicle_type} Captain(s).`);
        await notify(client,ids,'rides',ride.id,'offered','New ride request','Tap Accept or Decline.',{push:false});
        for(let i=0;i<ids.length;i+=50)pushOffers.push({captainIds:ids.slice(i,i+50),id:ride.id,expiresAt});
        if(!previous.length)await notify(client,[ride.customer_id],'rides',ride.id,'offered','Captain request sent','Waiting for Captain response.',{push:false});
        for(const id of ids)busyIds.add(id);
      }
      const {rows:[pending]}=await client.query(`SELECT count(*)::int AS count,max(expires_at) AS expires_at FROM ride_offers
        WHERE ride_id=$1 AND decision='offered' AND expires_at>clock_timestamp()`,[ride.id]);
      const status=pending.count?'offered':'searching';
      if(chosen.length||radius!==ride.search_radius_m||status!==ride.status){
        await client.query(`UPDATE rides SET status=$1,captain_id=NULL,offer_expires_at=$2,
          search_radius_m=$3,search_slots=$4,updated_at=now() WHERE id=$5`,
          [status,pending.expires_at,radius,slots,ride.id]);
        changed.push(ride.id);
      }else await client.query('UPDATE rides SET updated_at=now() WHERE id=$1',[ride.id]);
    }
    await client.query('COMMIT');
  }catch(error){await client.query('ROLLBACK');throw error;}
  finally{client.release();}
  await Promise.allSettled(pushOffers.map(offer=>sendNativePush(db,offer.captainIds,
    'New MoveRoute ride','Open Rides to accept or decline.',{service:'rides',bookingId:offer.id,eventType:'offered'},offer.expiresAt)));
  return changed;
}
// Server-side scheduled dispatch; only exposed via a separately authenticated endpoint.
export async function runScheduledDispatch(){
  const db=getDb();
  return dispatch(db);
}
async function navigationFocus(db,user,nativeOffer=false){
  if(!active(user,'customer','picker'))return fail('Sign in required.',401);
  const {rows:[ride]}=user.role==='picker'
    ?await db.query(`SELECT r.id,r.status,o.expires_at AS offer_expires_at FROM rides r
      LEFT JOIN ride_offers o ON o.ride_id=r.id AND o.captain_id=$1 AND o.decision='offered'
      WHERE r.archived_at IS NULL AND ((r.captain_id=$1 AND r.status IN ('accepted','arrived','in_progress')) OR
        (r.status='offered' AND o.expires_at>now()
        AND EXISTS(SELECT 1 FROM accounts WHERE id=$1 AND captain_online AND captain_dues_allowed(captain_dues_blocked_at,captain_dues_due_at))))
      ORDER BY (r.status='offered'),o.expires_at LIMIT 1`,[user.id])
    :await db.query(`SELECT id,status,
      CASE WHEN status='in_progress' AND drop_confirmation_expires_at>now() THEN drop_confirmation_id END AS drop_confirmation_id
      FROM rides
      WHERE customer_id=$1 AND archived_at IS NULL AND status IN ('searching','offered','accepted','arrived','in_progress')
      ORDER BY created_at DESC LIMIT 1`,[user.id]);
  const remaining=ride?.status==='offered'?Math.max(0,Date.parse(ride.offer_expires_at)-Date.now()):0;
  const result={ride:ride||null,...(user.role==='picker'?{offerRemainingMs:Number.isFinite(remaining)?remaining:0}:{})};
  // Only the signed-in Captain's current, unexpired offer is returned to the
  // native popup. No customer identity, contact details or OTP are included.
  if(nativeOffer&&user.role==='picker'){
    result.nativeOffer=null;
    result.offerRemainingMs=0;
    if(remaining>0){
      const {rows:[r]}=await db.query(`SELECT r.id,r.vehicle_type,r.pickup_address,r.pickup_landmark,r.drop_address,
        r.distance_km,r.fare,r.revised_fare,r.wait_fee_paise,r.commission,r.base_commission,r.night_surcharge_paise,
        r.payment_method,r.payment_status,o.expires_at AS offer_expires_at,a.drive_pass_until
        FROM rides r JOIN ride_offers o ON o.ride_id=r.id JOIN accounts a ON a.id=o.captain_id
        WHERE r.id=$1 AND o.captain_id=$2 AND r.archived_at IS NULL
          AND r.status='offered' AND o.decision='offered' AND o.expires_at>now() AND a.captain_online=true
          AND captain_dues_allowed(a.captain_dues_blocked_at,a.captain_dues_due_at)`,[ride.id,user.id]);
      if(r){
        const time=Math.max(0,Date.parse(r.offer_expires_at)-Date.now());
        const commission=bookingCommission(r,r.drive_pass_until);
        const fare=totalRidePaise(r),earnings=captainTripEarningsPaise({...r,commission});
        if(time>0&&Number.isFinite(fare)&&Number.isFinite(earnings)){
          result.offerRemainingMs=time;
          result.nativeOffer={id:r.id,vehicleType:r.vehicle_type,pickup:r.pickup_address,
            landmark:r.pickup_landmark,drop:r.drop_address,distanceKm:Number(r.distance_km),
            farePaise:prepaidRide(r)?Math.round(Number(r.fare)*100):fare,
            earningsPaise:earnings,prepaid:prepaidRide(r)};
        }
      }
    }
  }
  return reply(result);
}
async function listing(db,user){
  if(!active(user,'customer','picker','admin'))return fail('Sign in required.',401);
  const where=user.role==='admin'?'':user.role==='customer'?'AND r.customer_id=$1':"AND (r.captain_id=$1 AND r.status<>'offered' OR (r.status='offered' AND own_offer.expires_at>now()))";
  const values=user.role==='admin'?[]:[user.id];
  const refundRequired=`r.status='cancelled' AND EXISTS(
    SELECT 1 FROM razorpay_orders payment WHERE payment.ride_id=r.id AND payment.purpose='ride_prepaid'
      AND payment.captured_at IS NOT NULL AND payment.amount_paise>(
        SELECT COALESCE(sum(refund.amount_paise),0) FROM razorpay_refunds refund WHERE refund.order_id=payment.id
      )
  )`;
  const visible=user.role==='picker'?'r.archived_at IS NULL':`(r.archived_at IS NULL OR (${refundRequired}))`;
  const {rows}=await db.query(`SELECT r.*,
    ${user.role==='picker'?`CASE WHEN r.status='offered' THEN own_offer.expires_at ELSE r.offer_expires_at END AS offer_expires_at,`:''}
    ${user.role==='customer'?`(SELECT count(*)::int FROM ride_offers o WHERE o.ride_id=r.id) AS search_requested,
      (SELECT count(*)::int FROM ride_offers o WHERE o.ride_id=r.id
        AND (o.decision IN ('declined','expired') OR (o.decision='offered' AND o.expires_at<=now()))) AS search_unanswered,`:''}
    c.name customer_name,c.phone customer_phone,k.name captain_name,k.phone captain_phone,
    k.vehicle_no captain_vehicle_no,k.captain_lat,k.captain_lng,k.captain_location_at,k.drive_pass_until AS captain_pass_until,
    CASE WHEN r.status IN ('accepted','arrived','in_progress') THEN k.created_at END AS captain_joined_at,
    CASE WHEN r.status IN ('accepted','arrived','in_progress') THEN k.ride_photo_shared AND k.live_photo IS NOT NULL END AS captain_has_photo,
    CASE WHEN r.status IN ('accepted','arrived','in_progress') THEN
      (SELECT count(*)::int FROM rides past WHERE past.captain_id=k.id AND past.status='completed') END AS captain_completed_rides,
    CASE WHEN r.status IN ('accepted','arrived','in_progress') THEN (SELECT count(*)::int FROM ride_events history
      JOIN ride_offers previous_offer ON previous_offer.ride_id=history.ride_id AND previous_offer.captain_id=k.id
        AND previous_offer.offered_at>=now()-interval '30 days'
      WHERE history.actor_id=k.id AND history.status='searching' AND history.note<>'Captain declined this ride.'
        AND history.created_at>=previous_offer.offered_at) END AS captain_reassignments,
    ${user.role==='customer'?`CASE WHEN r.status='completed' THEN
      (SELECT EXTRACT(EPOCH FROM (MIN(e.created_at) FILTER (WHERE e.status='completed') -
        MIN(e.created_at) FILTER (WHERE e.status='in_progress')))::int
       FROM ride_events e WHERE e.ride_id=r.id AND e.status IN ('completed','in_progress'))
      END AS trip_duration_seconds,`:''}
    CASE WHEN r.status IN ('accepted','arrived','in_progress') THEN
      (SELECT round(avg(v.rating),1) FROM ride_reviews v WHERE v.captain_id=k.id) END captain_rating,
    EXISTS(SELECT 1 FROM ride_reviews review WHERE review.ride_id=r.id) AS rated,
    EXISTS(SELECT 1 FROM razorpay_orders o WHERE o.ride_id=r.id AND o.captured_at IS NULL) AS online_payment_pending,
    (SELECT o.payment_id FROM razorpay_orders o WHERE o.ride_id=r.id AND o.purpose='ride_prepaid') AS prepaid_payment_id,
    (SELECT COALESCE(sum(f.amount_paise),0) FROM razorpay_orders o JOIN razorpay_refunds f ON f.order_id=o.id WHERE o.ride_id=r.id) AS refunded_paise
    FROM rides r JOIN accounts c ON c.id=r.customer_id
    ${user.role==='picker'?`LEFT JOIN ride_offers own_offer ON own_offer.ride_id=r.id AND own_offer.captain_id=$1 AND own_offer.decision='offered'`:''}
    LEFT JOIN accounts k ON k.id=${user.role==='picker'?`CASE WHEN r.status='offered' AND own_offer.expires_at>now() THEN $1::uuid ELSE r.captain_id END`:'r.captain_id'}
    WHERE ${visible} ${where}
    ORDER BY ${user.role==='admin'?`(r.archived_at IS NOT NULL AND (${refundRequired})) DESC,`:''} r.created_at DESC LIMIT 100`,values);
  const policy=await settings(db);
  const data={rides:rows.map(r=>({...visibleRide(r,user),cancellation_preview_fee:r.payment_status==='collected'&&['razorpay','wallet'].includes(r.payment_method)?0:rideCancellationFee(policy,r)})),enabled:allowed()&&(user.role!=='customer'||canBookTestRide(user.phone))};
  if(user.role==='customer')data.legacyWalletBalancePaise=await customerWalletBalance(db,user.id);
  if(user.role==='picker'){
    await expireCaptainDues(db,user.id);
    const {rows:[captain]}=await db.query(`SELECT captain_dues_due_at,captain_dues_blocked_at,
      captain_dues_allowed(captain_dues_blocked_at,captain_dues_due_at) AS dues_allowed,
      captain_online AND captain_live_check_at>now()-interval '24 hours' AS online,
      captain_live_check_at>now()-interval '24 hours' AND ${activeCaptainWork} AS active_tracking
      FROM accounts WHERE id=$1`,[user.id]);
    data.captainDues=captainDuesPolicy(captain);
    data.captainOnline=Boolean(captain?.online&&!data.captainDues.locked);
    data.captainTracking=Boolean(captain?.active_tracking&&data.captainDues.locked);
    if(data.captainDues.locked)data.rides=data.rides.filter(ride=>ride.status!=='offered');
  }
  if(user.role==='admin'){
    data.settings=policy;
    const {rows:count}=await db.query("SELECT COUNT(*)::int online FROM accounts WHERE role='picker' AND status='active' AND captain_online AND captain_dues_allowed(captain_dues_blocked_at,captain_dues_due_at) AND captain_online_at>now()-interval '90 seconds'");
    data.onlineCaptains=count[0]?.online||0;
  }else if(user.role==='customer')data.settings=policy;
  if(user.role==='customer'||user.role==='picker')data.serverNow=Date.now();
  return reply(data);
}
async function createRide(db,user,body,request){
  if(!active(user,'customer'))return fail('Customer account required.',403);
  if(!canBookTestRide(user.phone))return fail('Passenger rides are disabled or this account is not on the private test allowlist.',403);
  if(!await withinLimit(db,request,'ride-create',8,user.id))return fail('Too many ride requests.',429);
  const type=vehicle(trim(body.vehicleType,16)),pickup=trim(body.pickup,240),drop=trim(body.drop,240);
  const lat=finite(body.pickupLat,-90,90),lng=finite(body.pickupLng,-180,180);
  const distance=finite(body.distance,0.1,100);
  const landmark=trim(body.pickupLandmark,120)||null;
  if(body.paymentPreference!=null&&body.paymentPreference!=='cash')return fail('Pay your Captain directly after the ride. Refresh and book again.',409);
  const dropLat=finite(body.destinationLat,-90,90),dropLng=finite(body.destinationLng,-180,180);
  if(!type||pickup.length<5||drop.length<5||lat===null||lng===null||distance===null)
    return fail('Choose pickup and drop addresses, a vehicle and a valid route.');
  if(!inJaipur(lat,lng)||!inJaipur(dropLat,dropLng))return fail('Ride pickup and destination must be inside the Jaipur service area.');
  if(body.consent!==true)return fail('Confirm that the pickup location and details are correct.');
  const schedule=body.scheduledAt?new Date(body.scheduledAt):null;
  if(schedule){
    const delta=schedule.getTime()-Date.now();
    if(!Number.isFinite(delta)||delta<15*60000||delta>7*24*3600000)
      return fail('Choose a pickup time between 15 minutes and 7 days from now.');
  }
  const s=await settings(db),pricing=rideNightQuote(s,type,distance,schedule||Date.now());
  const price=pricing.fare,commission=Math.round(pricing.base*s.commission_pct/100)+pricing.platformPaise/100;
  if(body.quotedFare!=null&&Math.round(Number(body.quotedFare)*100)!==Math.round(price*100))
    return fail('Fare changed. Check the updated price and book again.',409);
  const id='RD-'+randomBytes(8).toString('hex').toUpperCase(),code=String(100000+randomBytes(4).readUInt32BE()%900000);
  const firstStatus=schedule?'scheduled':'searching';
  const client=await db.connect();
  try{
    await client.query('BEGIN');
    await client.query('SELECT id FROM accounts WHERE id=$1 FOR UPDATE',[user.id]);
    const {rows:[activeBooking]}=await client.query(`SELECT id,status FROM rides WHERE customer_id=$1
      AND status IN ('awaiting_payment','scheduled','searching','offered','accepted','arrived','in_progress') LIMIT 1`,[user.id]);
    if(activeBooking){
      await client.query('ROLLBACK');
      if(activeBooking.status==='awaiting_payment')return reply({id:activeBooking.id,status:activeBooking.status,resumeRequired:true});
      return fail('Finish or cancel your existing ride before booking another.',409);
    }
    await client.query(`INSERT INTO rides(id,customer_id,vehicle_type,pickup_address,drop_address,pickup_lat,pickup_lng,drop_lat,drop_lng,distance_km,fare,commission,status,pickup_code_encrypted,scheduled_at,pickup_landmark,payment_preference,payment_status,night_surcharge_paise)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,'cash','pending',$17)`,
      [id,user.id,type,pickup,drop,lat,lng,dropLat,dropLng,distance,price,commission,firstStatus,encrypt(code),schedule,landmark,pricing.surchargePaise]);
    await event(client,id,user,firstStatus,schedule?'Customer scheduled a ride.':'Customer requested passenger ride.');
    await notify(client,[user.id],'rides',id,firstStatus,schedule?'Ride scheduled':'Looking for Captain',schedule?`Scheduled for ${schedule.toISOString()}.`:'Your ride request was created.');
    await client.query('COMMIT');
  }catch(error){await client.query('ROLLBACK');throw error;}
  finally{client.release();}
  if(schedule)return reply({id,fare:price,pickupCode:code,status:'scheduled'},201);
  await dispatch(db,id);
  const {rows:[created]}=await db.query('SELECT status FROM rides WHERE id=$1',[id]);
  return reply({id,fare:price,pickupCode:code,status:created?.status||firstStatus},201);
}
async function action(db,user,body,request){
  if(!active(user,'customer','picker','admin'))return fail('Sign in required.',401);
  const id=trim(body.id,32),act=trim(body.action,30);
  if(!/^RD-[0-9A-F]{16}$/.test(id))return fail('Invalid ride ID.');
  if(!await withinLimit(db,request,'ride-action',90,user.id))return fail('Too many requests.',429);
  const client=await db.connect();
  let result=null,dispatchAfter=false;
  let cancelPreview=0;
  try{
    await client.query('BEGIN');
    if(!['quote_drop_change','confirm_drop_change'].includes(act))await client.query('SELECT pg_advisory_xact_lock(74300819)');
    const {rows:[r]}=await client.query('SELECT * FROM rides WHERE id=$1 FOR UPDATE',[id]);
    if(!r||r.archived_at){await client.query('ROLLBACK');return fail('Ride not found.',404);}
    const admin=user.role==='admin',customer=user.id===r.customer_id;
    const offerAction=user.role==='picker'&&['accept','decline'].includes(act);
    const ownOffer=offerAction?(await client.query(`SELECT decision,expires_at,expires_at>clock_timestamp() AS valid
      FROM ride_offers WHERE ride_id=$1 AND captain_id=$2`,[id,user.id])).rows[0]:null;
    const captain=user.id===r.captain_id||Boolean(offerAction&&ownOffer);
    if(!admin&&!customer&&!captain){await client.query('ROLLBACK');return fail('Not authorized for this ride.',403);}
    if(['quote_drop_change','confirm_drop_change'].includes(act)&&customer&&r.status==='in_progress'){
      if(act==='quote_drop_change'){
        let quote;
        try{quote=await quoteChangedDrop(client,r,body);}
        catch(error){await client.query('ROLLBACK');return fail(error.message,409);}
        await client.query('UPDATE rides SET drop_quote=$2 WHERE id=$1',[id,JSON.stringify(quote)]);
        await client.query('COMMIT');
        return reply({quote});
      }
      const quote=r.drop_quote;
      if(!quote||quote.id!==body.quoteId||quote.expiresAt<=Date.now()){
        await client.query('ROLLBACK');
        return fail('This fare quote expired. Get a fresh quote for the new drop.',409);
      }
      await client.query(`UPDATE rides SET drop_address=$2,drop_lat=$3,drop_lng=$4,distance_km=$5,revised_fare=$6,
        drop_quote=NULL,drop_confirmation_id=NULL,drop_confirmation_expires_at=NULL,
        night_surcharge_paise=COALESCE($7,night_surcharge_paise),commission=COALESCE($8,commission),updated_at=now() WHERE id=$1`,
      [id,quote.label,quote.lat,quote.lng,quote.distanceKm,quote.revisedFare,quote.nightSurchargePaise??null,
        quote.nightSurchargePaise==null?null:(Math.round(Number(r.commission)*100)-nightPlatformPaise(r)+Math.floor(quote.nightSurchargePaise/2))/100]);
      await event(client,id,user,r.status,'Customer accepted a new drop and updated fare.');
      await notify(client,[r.captain_id],'rides',id,'drop_changed','Drop changed','Open your trip for the updated destination.',{push:false});
      await client.query('COMMIT');
      return reply({ok:true,status:r.status});
    }
    if(act==='set_drop_pin'&&customer&&['searching','offered','accepted','arrived','in_progress'].includes(r.status)&&r.drop_lat==null&&r.drop_lng==null){
      const lat=typeof body.dropLat==='number'?finite(body.dropLat,-90,90):null,lng=typeof body.dropLng==='number'?finite(body.dropLng,-180,180):null;
      if(lat===null||lng===null){await client.query('ROLLBACK');return fail('Could not capture destination GPS. Allow location access and retry.');}
      await client.query('UPDATE rides SET drop_lat=$1,drop_lng=$2,drop_confirmation_id=NULL,drop_confirmation_expires_at=NULL,updated_at=now() WHERE id=$3',[lat,lng,id]);
      await event(client,id,user,r.status,'Customer confirmed destination GPS on phone.');
      if(r.captain_id)await notify(client,[r.captain_id],'rides',id,r.status,'Drop location confirmed','Customer confirmed destination location.');
      await client.query('COMMIT');
      return reply({ok:true});
    }
    const presentOffer=r.status==='offered'&&ownOffer?.decision==='offered'&&ownOffer.valid;
    let status=null,note='';
    if(act==='cancel'&&(customer||admin)&&r.status==='awaiting_payment'){
      status='cancelled';note='Customer closed the unpaid booking.';
    }else if(act==='accept'&&captain&&presentOffer){
      const {rows:[availability]}=await client.query(`SELECT captain_online AND (
        captain_online_at > now()-interval '90 seconds' OR
        (captain_online_at > now()-interval '5 minutes' AND captain_location_at > now()-interval '5 minutes' AND EXISTS(
          SELECT 1 FROM native_device_tokens d WHERE d.account_id=accounts.id::text AND d.device_role='picker'
        ))) AS available,drive_pass_until,
        captain_dues_allowed(captain_dues_blocked_at,captain_dues_due_at) AS dues_allowed
        FROM accounts WHERE id=$1 FOR UPDATE`,[user.id]);
      if(!availability?.available||!availability.dues_allowed){
        await client.query('ROLLBACK');
        return fail(availability?.dues_allowed===false?captainDuesBlockedMessage:'Go online before accepting a ride.',409);
      }
      const {rows:[conflict]}=await client.query(`SELECT EXISTS(SELECT 1 FROM parcels WHERE captain_id=$1 AND status IN ('assigned','accepted','picked_up','in_transit')) AS busy`,[user.id]);
      if(conflict?.busy){await client.query('ROLLBACK');return fail('Complete your active parcel delivery first.',409);}
      const {rows:[rideConflict]}=await client.query(`SELECT EXISTS(SELECT 1 FROM rides WHERE captain_id=$1
        AND id<>$2 AND status IN ('accepted','arrived','in_progress')) AS busy`,[user.id,id]);
      if(rideConflict?.busy){await client.query('ROLLBACK');return fail('Complete your active ride first.',409);}
      const commission=bookingCommission(r,availability.drive_pass_until);
      await client.query('UPDATE rides SET base_commission=COALESCE(base_commission,commission),commission=$2,captain_id=$3 WHERE id=$1',[id,commission,user.id]);
      status='accepted';
      r.captain_id=user.id;
      await client.query("UPDATE ride_offers SET decision=CASE WHEN captain_id=$2 THEN 'accepted' ELSE 'withdrawn' END WHERE ride_id=$1 AND decision='offered'",[id,user.id]);
    }else if(act==='decline'&&captain&&presentOffer){
      note='Captain declined this ride.';dispatchAfter=true;
      await client.query("UPDATE ride_offers SET decision='declined' WHERE ride_id=$1 AND captain_id=$2",[id,user.id]);
      await event(client,id,user,'searching',note);
      // Keep other open requests alive. Dispatch will refill only the freed slot.
      result={ok:true,status:'declined'};
    }else if(act==='captain_cancel'&&captain&&['accepted','arrived'].includes(r.status)){
      note=trim(body.reason,300);
      if(r.status==='scheduled'&&!note)note='Scheduled ride cancelled';
      if(note.length<3){await client.query('ROLLBACK');return fail('Enter why you cannot complete this ride.');}
      status='searching';dispatchAfter=true;
      await client.query("UPDATE ride_offers SET decision='declined' WHERE ride_id=$1 AND captain_id=$2",[id,user.id]);
    }else if(act==='arrive'&&captain&&r.status==='accepted'){
      const {rows:[gps]}=await client.query(`SELECT captain_lat,captain_lng,captain_gps_accuracy_m,captain_gps_measured_at
        FROM accounts WHERE id=$1 AND captain_location_at>now()-interval '30 seconds'`,[r.captain_id]);
      const checked=validateDropLocation({dropLat:r.pickup_lat,dropLng:r.pickup_lng,lat:gps?.captain_lat,
        lng:gps?.captain_lng,accuracy:gps?.captain_gps_accuracy_m,capturedAt:Date.parse(gps?.captain_gps_measured_at)});
      if(!checked.ok){await client.query('ROLLBACK');return fail('Reach the pickup and wait for accurate live GPS before marking arrival.',409);}
      status='arrived';
    }else if(act==='start'&&captain&&r.status==='arrived'){
      if(r.code_attempts>=8){await client.query('ROLLBACK');return fail('Too many incorrect codes. Contact Admin.',429);}
      if(!match(r.pickup_code_encrypted,body.code)){
        await client.query('UPDATE rides SET code_attempts=code_attempts+1 WHERE id=$1',[id]);
        await client.query('COMMIT');return fail('Incorrect ride pickup code.');
      }
      status='in_progress';
    }else if(r.status==='in_progress'&&((captain&&['finish','request_drop_completion'].includes(act))||(customer&&act==='answer_drop_completion'))){
      const pending=r.drop_confirmation_id&&Date.parse(r.drop_confirmation_expires_at)>Date.now();
      if(act==='answer_drop_completion'){
        if(!pending||body.confirmationId!==r.drop_confirmation_id||!['yes','no'].includes(body.answer)){
          await client.query('ROLLBACK');return fail('This confirmation has expired. Ask your Captain for a new request.',409);
        }
        if(body.answer==='no'){
          await client.query(`UPDATE rides SET drop_confirmation_id=NULL,drop_confirmation_expires_at=NULL,
            drop_confirmation_declined_at=now(),updated_at=now() WHERE id=$1`,[id]);
          await event(client,id,user,r.status,'Customer declined early ride completion.');
          await notify(client,[r.captain_id],'rides',id,'drop_completion_declined','Customer has not reached drop','Continue the trip to the drop location.');
          await client.query('COMMIT');
          return reply({ok:true,status:r.status,dropConfirmation:'declined'});
        }
        note='Customer confirmed arrival at drop.';
      }else if(act==='request_drop_completion'){
        await client.query(`UPDATE rides SET drop_confirmation_id=COALESCE($2,drop_confirmation_id),drop_confirmation_expires_at=now()+interval '3 minutes',
          drop_confirmation_declined_at=NULL,updated_at=now() WHERE id=$1`,[id,pending?null:randomUUID()]);
        if(!pending){
          await event(client,id,user,r.status,'Captain requested customer confirmation at drop.');
          await notify(client,[r.customer_id],'rides',id,'drop_completion_requested','Confirm ride drop','Have you reached your drop? Answer Yes or No in your active ride.',{push:false});
        }
        await client.query('COMMIT');
        if(!pending)await sendNativePush(db,[r.customer_id],'Confirm ride drop','Open MoveRoute to confirm arrival.',
          {service:'rides',bookingId:id,eventType:'drop_completion_requested'}).catch(()=>{});
        return reply({ok:true,dropConfirmation:'pending'});
      }else{
        const {rows:[gps]}=await client.query(`SELECT captain_lat,captain_lng,captain_gps_accuracy_m,captain_gps_measured_at
          FROM accounts WHERE id=$1 AND (captain_online OR NOT captain_dues_allowed(captain_dues_blocked_at,captain_dues_due_at))
          AND captain_location_at>now()-interval '30 seconds'`,[r.captain_id]);
        const checked=validateDropLocation({dropLat:r.drop_lat,dropLng:r.drop_lng,lat:gps?.captain_lat,
          lng:gps?.captain_lng,accuracy:gps?.captain_gps_accuracy_m,capturedAt:Date.parse(gps?.captain_gps_measured_at)});
        if(!checked.ok){await client.query('ROLLBACK');return fail(checked.error+' You can request customer confirmation.',409);}
        await client.query(`UPDATE rides SET drop_verified_lat=$2,drop_verified_lng=$3,drop_gps_accuracy_m=$4,
          drop_distance_m=$5,drop_verified_at=now() WHERE id=$1`,[id,gps.captain_lat,gps.captain_lng,gps.captain_gps_accuracy_m,checked.distance]);
      }
      await client.query('UPDATE rides SET drop_confirmation_id=NULL,drop_confirmation_expires_at=NULL WHERE id=$1',[id]);
      status='completed';
      if(r.payment_method!=='razorpay'&&r.revised_fare!=null&&Number(r.revised_fare)<Number(r.fare)){
        const nightShare=nightPlatformPaise(r);
        const dayFare=(Math.round(Number(r.revised_fare)*100)-Number(r.night_surcharge_paise||0))/100;
        r.commission=(Math.min(Math.round(Number(r.commission)*100)-nightShare,Math.floor(dayFare*.2)*100)+nightShare)/100;
        await client.query('UPDATE rides SET commission=$2 WHERE id=$1',[id,r.commission]);
      }
      if(prepaidRide(r)){
        const walletRefund=r.payment_method==='wallet'?Math.round(Number(r.fare)*100)-totalRidePaise(r):0;
        if(walletRefund>0){
          await client.query('SELECT id FROM accounts WHERE id=$1 FOR UPDATE',[r.customer_id]);
          await customerWalletEntry(client,r.customer_id,id,'ride_refund',walletRefund);
        }
        await settlePrepaidRide(client,r);
        if(!rideAdjustmentDuePaise(r))result={paymentStatus:'collected'};
      }
    }else if(act==='collect_payment'&&captain&&r.status==='completed'&&!rideFullyPaid(r)){
      // Direct UPI is collected by the Captain, not through the platform gateway.
      // Keep the cash default for older deployed clients.
      const method=body.paymentMethod??'cash';
      if(!['cash','upi'].includes(method)){
        await client.query('ROLLBACK');return fail('Choose Cash or UPI.',409);
      }
      if(body.paymentReceived!==true){
        await client.query('ROLLBACK');return fail('Confirm payment only after receiving it.');
      }
      const {rows:[online]}=await client.query('SELECT id FROM razorpay_orders WHERE ride_id=$1 AND captured_at IS NULL',[id]);
      if(online){await client.query('ROLLBACK');return fail('Customer already opened Razorpay checkout for this ride.',409);}
      if(method==='upi'){
        const {rows:[profile]}=await client.query(`SELECT 1 FROM captain_payment_profiles
          WHERE captain_id=$1 AND length(trim(upi_id))>0 AND octet_length(qr_image)>0`,[user.id]);
        if(!profile){await client.query('ROLLBACK');return fail('Save your UPI ID and QR code in Profile first.',409);}
      }
      if(prepaidRide(r)){
        await client.query('UPDATE rides SET adjustment_paid_at=now(),adjustment_payment_method=$2,updated_at=now() WHERE id=$1',[id,method]);
      }else await recordCollectedRide(client,r,method);
      await event(client,id,user,'payment_collected',`Payment received: ${method}.`);
      await notify(client,[r.customer_id,r.captain_id],'rides',id,'payment_collected','Payment received','Rate your experience.');
      result={ok:true,paymentStatus:'collected'};
    }
    else if(act==='cancel'&&(customer||admin)&&['scheduled','searching','offered','accepted','arrived'].includes(r.status)){
      note=trim(body.reason,300);
      if(note.length<3){await client.query('ROLLBACK');return fail('Enter cancellation reason.');}
      status='cancelled';
      const {rows:[rules]}=await client.query('SELECT * FROM ride_settings WHERE id=1');
      const prepaid=r.payment_status==='collected'&&['wallet','razorpay'].includes(r.payment_method);
      cancelPreview=admin||prepaid?0:(rideCancellationFee(rules,r)??0);
      if(prepaid&&r.payment_method==='wallet'){
        await client.query('SELECT id FROM accounts WHERE id=$1 FOR UPDATE',[r.customer_id]);
        await customerWalletEntry(client,r.customer_id,id,'ride_refund',Math.round(Number(r.fare)*100));
      }
    }else if(act==='waive'&&admin&&r.status==='cancelled'&&r.cancellation_fee_status==='provisional'){
      await client.query("UPDATE rides SET cancellation_fee=0,cancellation_fee_status='waived',updated_at=now() WHERE id=$1",[id]);
      await event(client,id,user,'cancelled','Admin waived provisional cancellation fee.');
      result={ok:true,cancellationFee:0,cancellationFeeStatus:'waived'};
    }else if(act==='rate'&&customer&&r.status==='completed'){
      if(!rideFullyPaid(r)){await client.query('ROLLBACK');return fail('Rating is available after payment is received.',409);}
      const rating=finite(body.rating,1,5),comment=trim(body.comment,400);
      if(!Number.isInteger(rating)||!r.captain_id){await client.query('ROLLBACK');return fail('Choose a rating from 1 to 5.');}
      const reviewInsert=await client.query(`INSERT INTO ride_reviews(ride_id,customer_id,captain_id,rating,comment,feedback_tags) VALUES($1,$2,$3,$4,$5,$6)
        ON CONFLICT(ride_id) DO NOTHING`,[id,user.id,r.captain_id,rating,comment,ratingTags(user.role,body.feedbackTags)]);
      if(!reviewInsert.rowCount){await client.query('ROLLBACK');return fail('Already rated.',409);}
      await notify(client,[r.captain_id],'rides',id,'rated','Customer rated your ride',`${rating} stars`);
      result={ok:true};
    }else if(act==='message'){
      const message=trim(body.message,1000),category=trim(body.category,40);
      if(category&&!supportCategories.has(category)){await client.query('ROLLBACK');return fail('Choose a valid help topic.');}
      if(!message){await client.query('ROLLBACK');return fail('Message cannot be blank.');}
      const ticketId=randomUUID();
      await client.query('INSERT INTO ride_support(id,ride_id,sender_id,message,category) VALUES($1,$2,$3,$4,$5)',[ticketId,id,user.id,message,category||null]);
      result={ok:true,ticketId,...(category?{helpCategory:category}:{})};
      if(category){
        const {rows:admins}=await client.query("SELECT id FROM accounts WHERE role='admin' AND status='active'");
        await notify(client,admins.map(admin=>admin.id),'rides',id,'help_request','Ride help request',category);
      }
    }else{await client.query('ROLLBACK');return fail('This ride action is not available now.',409);}
    if(status){
      if(status==='cancelled')await client.query("UPDATE ride_offers SET decision='withdrawn' WHERE ride_id=$1 AND decision='offered'",[id]);
      const waitFeePaise=status==='in_progress'?pickupWaitPaise(r.vehicle_type,r.pickup_arrived_at):0;
      await client.query(`UPDATE rides SET status=$1,captain_id=CASE WHEN $1='searching' THEN NULL ELSE captain_id END,
         offer_expires_at=NULL,code_attempts=CASE WHEN $1='in_progress' THEN 0 ELSE code_attempts END,
         cancelled_reason=CASE WHEN $1='cancelled' THEN $3 ELSE cancelled_reason END,
         accepted_at=CASE WHEN $1='accepted' THEN now() ELSE accepted_at END,
         pickup_arrived_at=CASE WHEN $1='arrived' THEN now() WHEN $1='searching' THEN NULL ELSE pickup_arrived_at END,
         wait_fee_paise=CASE WHEN $1='in_progress' THEN $5 WHEN $1='searching' THEN 0 ELSE wait_fee_paise END,
         cancellation_fee=CASE WHEN $1='cancelled' THEN $4 ELSE cancellation_fee END,
         cancellation_fee_status=CASE WHEN $1='cancelled' AND $4>0 THEN 'provisional' WHEN $1='cancelled' THEN 'none' ELSE cancellation_fee_status END,
         updated_at=now() WHERE id=$2`,[status,id,note,cancelPreview,waitFeePaise]);
      await event(client,id,user,status,note||act);
      const notices={accepted:'Captain accepted your ride',arrived:'Captain reached pickup',in_progress:'Ride started',completed:'Ride completed',cancelled:'Ride cancelled',searching:'Finding another Captain'};
      const captainNotices={accepted:'Ride accepted',arrived:'Pickup arrival recorded',in_progress:'Ride started',completed:rideFullyPaid(r)?'Ride completed':'Ride completed — collect payment',cancelled:'Ride cancelled',searching:'Ride reassignment started'};
      const waitingNotice=status==='in_progress'
        ?`Pickup waiting charge: ₹${(waitFeePaise/100).toFixed(2)} · ${waitFeePaise/pickupWaitRatePaise(r.vehicle_type)} paid min.`
        :note||'';
      if(act!=='decline')await notify(client,[r.customer_id],'rides',id,status,notices[status]||`Ride ${status}`,waitingNotice);
      if(status!=='searching')await notify(client,[r.captain_id],'rides',id,status,captainNotices[status]||`Ride ${status}`,note||'');
      result={...result,ok:true,status,...(status==='cancelled'?{cancellationFee:cancelPreview,cancellationFeeStatus:cancelPreview?'provisional':'none'}:{})};
    }
    await client.query('COMMIT');
  }catch(e){await client.query('ROLLBACK');throw e;}
  finally{client.release();}
  if(dispatchAfter)await dispatch(db,id);
  if(result?.paymentStatus==='collected')await sendRideCompletionEmails(db,id);
  return reply(result);
}
async function updateSettings(db,user,body){
  if(!active(user,'admin'))return fail('Admin only.',403);
  const keys=['bike_base','bike_per_km','bike_minimum','auto_base','auto_per_km','auto_minimum','cab_base','cab_per_km','cab_minimum','included_km','commission_pct','max_search_km','offer_seconds','cancel_free_grace_seconds','cancel_percent','cancel_fee_cap'];
  const bounds=[[1,10000],[1,2000],[1,10000],[1,10000],[1,2000],[1,10000],[1,10000],[1,2000],[1,10000],[0,20],[0,20],[1,100],[20,180],[0,600],[0,10],[0,100]];
  const values=keys.map((key,i)=>finite(body[key],...bounds[i]));
  if(values.some(v=>!Number.isInteger(v)))return fail('Enter valid whole-number pricing and dispatch settings.');
  await db.query(`UPDATE ride_settings SET ${keys.map((name,i)=>`${name}=$${i+1}`).join(',')},updated_at=now() WHERE id=1`,values);
  return reply({ok:true});
}
async function details(db,user,body){
  if(!active(user,'customer','picker','admin'))return fail('Sign in required.',401);
  const {rows:[r]}=await db.query('SELECT id,customer_id,captain_id FROM rides WHERE id=$1',[trim(body.id,32)]);
  if(!r||!(user.role==='admin'||r.customer_id===user.id||r.captain_id===user.id))return fail('Ride not found.',404);
  const {rows:events}=await db.query('SELECT status,note,created_at FROM ride_events WHERE ride_id=$1 ORDER BY created_at',[r.id]);
  const {rows:messages}=await db.query('SELECT m.id,m.category,m.message,m.created_at,a.name FROM ride_support m JOIN accounts a ON a.id=m.sender_id WHERE m.ride_id=$1 AND (m.category IS NULL OR m.sender_id=$2 OR $3::boolean) ORDER BY m.created_at LIMIT 100',[r.id,user.id,user.role==='admin']);
  return reply({events,messages});
}
export async function handleRideRequest(request,route,db=getDb()){
  const user=await loadUser(db,request);
  if(request.method==='GET'){
    if(route==='ride-focus')return navigationFocus(db,user,new URL(request.url).searchParams.get('nativeOffer')==='1');
    if(route==='ride-captain-photo')return rideCaptainPhoto(db,user,new URL(request.url).searchParams.get('id'));
    return route==='ride-list'?listing(db,user):fail('Unknown route.',404);
  }
  if(request.method!=='POST'||!sameOrigin(request)||!request.headers.get('content-type')?.startsWith('application/json'))return fail('Invalid request origin or type.',403);
  const raw=await request.text();
  if(raw.length>12000)return fail('Request too large.',413);
  let body;try{body=JSON.parse(raw);}catch{return fail('Invalid data.');}
  if(!body||typeof body!=='object'||Array.isArray(body))return fail('Invalid data.');
  if(route==='ride-book')return createRide(db,user,body,request);
  if(route==='ride-action')return action(db,user,body,request);
  if(route==='ride-settings')return updateSettings(db,user,body);
  if(route==='ride-details')return details(db,user,body);
  if(route==='ride-dispatch'){
    if(!active(user,'customer','picker','admin'))return fail('Sign in required.',401);
    if(!allowed())return reply({ok:true,updated:0});
    if(!await withinLimit(db,request,'ride-dispatch',150,user.id))return fail('Too many requests.',429);
    const changed=await dispatch(db);
    return reply({ok:true,updated:changed.length});
  }
  return fail('Unknown route.',404);
}
