import {activeCaptainWork,captainDuesBlockedMessage,expireCaptainDues} from './captain-dues.js';
import {parcelWeightLimit} from '../public/lib/parcel-limits.js';
import {dispatchLock} from './captain-operations.js';
import {bookingCommission,recordDeliveredParcel} from './ride-settlement.js';
import {assignParcelManually,dispatchParcels} from './parcel-dispatch.js';
import {inJaipur} from '../public/lib/jaipur-zone.js';
import {notify} from './app-experience-api.js';
import {randomBytes, randomUUID, createHash, createCipheriv, createDecipheriv, timingSafeEqual} from 'node:crypto';
import {loadUser, trim, withinLimit} from './auth.js';
import {getDb} from './db.js';

const reply=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'no-store'}});
const bad=(message,status=422)=>reply({error:message},status);
const okUser=(user,...roles)=>user?.status==='active'&&roles.includes(user.role);
const vehicleLabels={bike:'Bike',auto:'Auto',tuktuk:'Tuk Tuk / Loader',mini_truck:'Mini truck',big_truck:'Big truck'};

function secretKey(){
  const key=process.env.PARCEL_CODE_SECRET;
  if(!key||key.length<32)throw new Error('PARCEL_CODE_SECRET must be configured as a random string of at least 32 characters.');
  return createHash('sha256').update(key).digest();
}
function encryptCode(code){
  const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',secretKey(),iv);
  return Buffer.concat([iv,cipher.update(code,'utf8'),cipher.final(),cipher.getAuthTag()]).toString('base64');
}
function decryptCode(encrypted){
  const packed=Buffer.from(encrypted,'base64'),iv=packed.subarray(0,12),tag=packed.subarray(-16),cipher=createDecipheriv('aes-256-gcm',secretKey(),iv);
  cipher.setAuthTag(tag);
  return Buffer.concat([cipher.update(packed.subarray(12,-16)),cipher.final()]).toString();
}
function codeMatches(stored,provided){
  if(!/^\d{6}$/.test(String(provided||'')))return false;
  const wanted=Buffer.from(decryptCode(stored)),given=Buffer.from(provided);
  return wanted.length===given.length&&timingSafeEqual(wanted,given);
}
function originOK(request){
  const origin=request.headers.get('origin');
  if(!origin)return false;
  try{
    const host=process.env.VERCEL==='1'?(request.headers.get('x-forwarded-host')||request.headers.get('host')):new URL(request.url).host;
    const scheme=process.env.VERCEL==='1'?'https:':new URL(request.url).protocol;
    const parsed=new URL(origin);
    return parsed.host===host&&parsed.protocol===scheme;
  }catch{return false;}
}
function number(value,min,max){const n=Number(value);return Number.isFinite(n)&&n>=min&&n<=max?n:null;}
function coords(value,low,high){return value===null||value===''||value===undefined?null:number(value,low,high);}
function vehicleType(value){return Object.hasOwn(vehicleLabels,value)?value:null;}
function vehicleSurcharge(settings,type){return Number(settings[`${type}_surcharge`]||0);}
function cost(settings,distance,weight,priority,type){
  return settings.base_fare+Math.max(0,Math.ceil(distance-settings.included_km))*settings.per_km+(weight>5?settings.medium_surcharge:0)+(priority?settings.priority_surcharge:0)+vehicleSurcharge(settings,type);
}
function viewParcel(p,user){
  const showCodes=user.role==='customer'&&p.customer_id===user.id;
  return {...p,pickup_code_encrypted:undefined,delivery_code_encrypted:undefined,
    pickup_code:showCodes?decryptCode(p.pickup_code_encrypted):undefined,
    delivery_code:showCodes?decryptCode(p.delivery_code_encrypted):undefined,
    receiver_phone:showCodes||user.role==='admin'||user.id===p.captain_id?p.receiver_phone:undefined};
}
async function settings(db){
  const {rows:[s]}=await db.query('SELECT * FROM parcel_settings WHERE id=1');
  return s;
}
async function alert(db,userId,parcelId,message){
  if(!userId)return;
  await db.query('INSERT INTO parcel_notifications(id,account_id,parcel_id,message) VALUES($1,$2,$3,$4)',[randomUUID(),userId,parcelId,message]);
}
async function alertAdmins(db,parcelId,message){
  await db.query("INSERT INTO parcel_notifications(id,account_id,parcel_id,message) SELECT gen_random_uuid(),id,$1,$2 FROM accounts WHERE role='admin' AND status='active'",[parcelId,message]);
}
async function event(db,parcelId,user,status,detail=''){
  await db.query('INSERT INTO parcel_events(id,parcel_id,actor_id,status,detail) VALUES ($1,$2,$3,$4,$5)',[randomUUID(),parcelId,user?.id||null,status,detail]);
}
async function listing(db,user){
  if(!okUser(user,'customer','picker','admin'))return bad('Sign in to continue.',401);
  const clause=user.role==='admin'?'':user.role==='customer'?' WHERE p.customer_id=$1':' WHERE p.captain_id=$1';
  const args=user.role==='admin'?[]:[user.id];
  const {rows}=await db.query(`SELECT p.*, c.name AS customer_name,c.phone AS customer_phone,k.name AS captain_name,k.phone AS captain_phone FROM parcels p JOIN accounts c ON c.id=p.customer_id LEFT JOIN accounts k ON k.id=p.captain_id${clause} ORDER BY p.created_at DESC LIMIT 150`,args);
  const {rows:note}=await db.query('SELECT id,parcel_id,message,is_read,created_at FROM parcel_notifications WHERE account_id=$1 ORDER BY created_at DESC LIMIT 40',[user.id]);
  const s=await settings(db);
  const result={parcels:rows.map(row=>viewParcel(row,user)),notifications:note,settings:s};
  if(user.role==='picker'){
    const {rows:[captain]}=await db.query("SELECT (captain_online AND captain_dues_allowed(captain_dues_blocked_at,captain_dues_due_at)) AS captain_online,(captain_online AND captain_dues_allowed(captain_dues_blocked_at,captain_dues_due_at) AND captain_online_at > now() - interval '90 seconds') AS captain_available,captain_lat,captain_lng,captain_location_at,vehicle_type FROM accounts WHERE id=$1",[user.id]);
    result.captain=captain||{captain_online:false};
  }
  if(user.role==='admin'){
    const {rows:pickers}=await db.query("SELECT a.id,a.name,a.phone,a.city,CASE WHEN a.suspended_until>now() THEN 'suspended' ELSE a.status END AS status,a.vehicle_type,a.vehicle_no,(a.captain_online AND captain_dues_allowed(a.captain_dues_blocked_at,a.captain_dues_due_at)) AS captain_online,(a.captain_online AND captain_dues_allowed(a.captain_dues_blocked_at,a.captain_dues_due_at) AND a.captain_online_at > now() - interval '90 seconds' AND a.captain_live_check_at > now() - interval '24 hours') AS captain_available,a.captain_lat,a.captain_lng,a.captain_location_at,a.captain_online_at, (a.aadhaar_front IS NOT NULL AND a.aadhaar_back IS NOT NULL AND a.vehicle_rc IS NOT NULL AND a.driving_license IS NOT NULL AND a.live_photo IS NOT NULL) AS documents_complete FROM accounts a WHERE a.role='picker' ORDER BY a.name");
    result.captains=pickers;
    const {rows:disputes}=await db.query('SELECT d.*,a.name AS opened_name FROM parcel_disputes d JOIN accounts a ON a.id=d.opened_by ORDER BY d.created_at DESC LIMIT 100');
    result.disputes=disputes;
    const {rows:reviews}=await db.query('SELECT captain_id,round(avg(rating)::numeric,1) rating,count(*) total FROM parcel_reviews GROUP BY captain_id');
    result.ratings=reviews;
  }
  return reply(result);
}
async function create(db,user,body,request){
  if(!okUser(user,'customer'))return bad('Only customers can book parcels.',403);
  if(!await withinLimit(db,request,'parcel-book',12))return bad('Too many booking attempts. Try again later.',429);
  const pickup=trim(body.pickup,240),drop=trim(body.drop,240),description=trim(body.description,160),receiver=trim(body.receiverName,90),phone=trim(body.receiverPhone,15);
  const selectedVehicle=vehicleType(trim(body.vehicleType,20));
  const maxWeight=parcelWeightLimit(selectedVehicle);
  if(!maxWeight)return bad('Choose Bike or Auto for parcel delivery.');
  const weight=number(body.weight,0.1,maxWeight),distance=number(body.distance,0.1,100);
  if(!weight)return bad('Parcel weight must be at most '+maxWeight+' kg for this vehicle.');
  const priority=body.priority===true;
  const forbidden=/\b(cash|currency|gold|jewellery|jewelry|weapon|gun|ammunition|explosive|drugs|alcohol|tobacco|medicine|flammable|hazardous|live animal)\b/i;
  if(pickup.length<5||drop.length<5||!weight||!distance||receiver.length<2||!/^[6-9][0-9]{9}$/.test(phone)||description.length<3||!selectedVehicle)
    return bad('Enter pickup/drop addresses, parcel weight, distance, vehicle type, contents and receiver details.');
  if(forbidden.test(description))return bad('This item is not accepted under the parcel safety policy.');
  if(body.policyAccepted!==true)return bad('Accept the parcel safety policy before booking.');
  const pickupLat=coords(body.pickupLat,-90,90),pickupLng=coords(body.pickupLng,-180,180),dropLat=coords(body.dropLat,-90,90),dropLng=coords(body.dropLng,-180,180);
  if(!inJaipur(pickupLat,pickupLng)||!inJaipur(dropLat,dropLng))return bad('Parcel pickup and delivery must be inside the Jaipur service area.');
  const s=await settings(db),fare=cost(s,distance,weight,priority,selectedVehicle),commission=Math.round(fare*s.commission_pct/100);
  const id='MP-'+randomBytes(8).toString('hex').toUpperCase();
  const pickupCode=String(100000+randomBytes(4).readUInt32BE()%900000),deliveryCode=String(100000+randomBytes(4).readUInt32BE()%900000);
  await db.query(`INSERT INTO parcels(id,customer_id,pickup_address,drop_address,pickup_lat,pickup_lng,drop_lat,drop_lng,distance_km,weight_kg,description,receiver_name,receiver_phone,vehicle_type,priority,fare,commission,status,pickup_code_encrypted,delivery_code_encrypted)
    VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,'requested',$18,$19)`,
    [id,user.id,pickup,drop,pickupLat,pickupLng,dropLat,dropLng,distance,weight,description,receiver,phone,selectedVehicle,priority,fare,commission,encryptCode(pickupCode),encryptCode(deliveryCode)]);
  await event(db,id,user,'requested','Customer booked parcel');
  await notify(db,[user.id],'parcel',id,'requested','Parcel booked','Waiting for assignment.');
  await alert(db,user.id,id,'Your parcel request was received. Save your pickup and delivery codes.');
  await alertAdmins(db,id,'New parcel booking '+id+' is queued for Captain assignment.');
  await dispatchParcels(db).catch(error=>console.error('Parcel dispatch',error.code||error.name));
  return reply({id,fare,pickupCode,deliveryCode},201);
}
async function captainPresence(db,user,body,request){
  if(!okUser(user,'picker'))return bad('Only an approved captain can update availability.',403);
  if(!await withinLimit(db,request,'captain-presence',480,user.id))return bad('Too many GPS or availability updates.',429);
  const action=trim(body.action,30);
  if(['online','heartbeat','location'].includes(action))await expireCaptainDues(db,user.id);
  if(action==='online'){
    const online=body.online===true;
    const {rowCount}=await db.query("UPDATE accounts SET captain_online=$1,captain_online_at=now(),captain_location_at=CASE WHEN $1 THEN captain_location_at ELSE NULL END WHERE id=$2 AND role='picker' AND status='active' AND (suspended_until IS NULL OR suspended_until<=now()) AND ($1=false OR captain_live_check_at > now()-interval '24 hours') AND ($1=false OR captain_dues_allowed(captain_dues_blocked_at,captain_dues_due_at))",[online,user.id]);
    if(rowCount)return reply({ok:true,online});
    if(online){
      const {rows:[account]}=await db.query('SELECT captain_dues_allowed(captain_dues_blocked_at,captain_dues_due_at) AS allowed FROM accounts WHERE id=$1',[user.id]);
      if(account?.allowed===false)return bad(captainDuesBlockedMessage,409);
    }
    return bad(online?'24-hour live photo required before going online. Open Captain verification and take a new photo.':'Captain account unavailable.',409);
  }
  if(action==='heartbeat'){
    const {rowCount}=await db.query("UPDATE accounts SET captain_online_at=now() WHERE id=$1 AND role='picker' AND captain_online=true AND captain_dues_allowed(captain_dues_blocked_at,captain_dues_due_at) AND status='active' AND (suspended_until IS NULL OR suspended_until<=now()) AND captain_live_check_at > now()-interval '24 hours'",[user.id]);
    return rowCount?reply({ok:true}):bad('Go online before sending a heartbeat.',409);
  }
  if(action==='location'){
    const lat=coords(body.lat,-90,90),lng=coords(body.lng,-180,180);
    if(lat===null||lng===null)return bad('Invalid GPS coordinates.');
    const accuracy=typeof body.accuracy==='number'?coords(body.accuracy,0,65):null;
    if(body.accuracy!=null&&accuracy===null)return bad('Wait for a more accurate GPS fix.',422);
    const timestamp=body.measuredAt,now=Date.now();
    if(!Number.isFinite(timestamp)||timestamp<now-30000||timestamp>now+5000)
      return bad('Wait for a fresh GPS fix.',422);
    const measuredAt=new Date(timestamp);
    // Both the WebView and Android foreground service upload GPS. Serialize
    // eligible updates and never let a repeated/older fix refresh live location.
    // A valid but superseded fix is a successful no-op, not an offline error.
    const {rows:[result]}=await db.query(`WITH eligible AS MATERIALIZED (
      SELECT id FROM accounts WHERE id=$3 AND role='picker' AND status='active'
        AND (CASE WHEN captain_dues_allowed(captain_dues_blocked_at,captain_dues_due_at)
          THEN captain_online ELSE ${activeCaptainWork} END)
        AND (suspended_until IS NULL OR suspended_until<=now())
        AND captain_live_check_at > now()-interval '24 hours' FOR UPDATE
    ), captain AS (
      UPDATE accounts SET captain_lat=$1,captain_lng=$2,captain_location_at=now(),captain_online_at=CASE WHEN captain_online THEN now() ELSE NULL END,
        captain_gps_accuracy_m=$4,captain_gps_measured_at=$5
      WHERE id IN (SELECT id FROM eligible)
        AND (captain_gps_measured_at IS NULL OR captain_gps_measured_at<$5::timestamptz) RETURNING id
    ), deliveries AS (
      UPDATE parcels SET captain_lat=$1,captain_lng=$2,location_updated_at=now()
      WHERE captain_id IN (SELECT id FROM captain) AND status IN ('accepted','picked_up','in_transit')
    ) SELECT EXISTS(SELECT 1 FROM eligible) eligible,EXISTS(SELECT 1 FROM captain) updated`,[lat,lng,user.id,accuracy,measuredAt]);
    return result?.eligible?reply({ok:true,locationUpdated:result.updated}):bad('Go online before sharing your location.',409);
  }
  return bad('Invalid availability action.');
}
async function task(db,user,body,request){
  if(!okUser(user,'admin','customer','picker'))return bad('Sign in to continue.',401);
  const id=trim(body.id,30),action=trim(body.action,40);
  if(!/^MP-[A-F0-9]{16}$/.test(id))return bad('Invalid parcel number.');
  if(!await withinLimit(db,request,'parcel-action',100,user.id))return bad('Too many requests.',429);
  const {rows:[p]}=await db.query('SELECT * FROM parcels WHERE id=$1',[id]);
  if(!p)return bad('Parcel not found.',404);
  const admin=user.role==='admin',customer=user.id===p.customer_id,captain=user.id===p.captain_id;
  if(!admin&&!customer&&!captain)return bad('Not authorized for this parcel.',403);
  let newStatus=null,newCaptain=p.captain_id,reason='',addition={};
  if(action==='assign'&&admin&&['requested','assigned','accepted'].includes(p.status)){
    const assigned=trim(body.captainId,36);
    newStatus='assigned';newCaptain=assigned;
  }else if(action==='accept'&&captain&&p.status==='assigned')newStatus='accepted';
  else if(action==='decline'&&captain&&p.status==='assigned'){
    newStatus='requested';newCaptain=null;reason='Captain declined parcel offer.';
    await db.query('INSERT INTO parcel_offers(parcel_id,captain_id) VALUES($1,$2) ON CONFLICT DO NOTHING',[id,user.id]);
  }
  else if(action==='pickup'&&captain&&p.status==='accepted'){
    if(p.code_attempts>=8)return bad('Too many incorrect attempts. Contact Admin.',429);
    if(!codeMatches(p.pickup_code_encrypted,body.code)){
      await db.query('UPDATE parcels SET code_attempts=code_attempts+1 WHERE id=$1',[id]);return bad('Incorrect pickup code.');
    }
    newStatus='picked_up';addition.code_attempts=0;
  }else if(action==='in_transit'&&captain&&p.status==='picked_up')newStatus='in_transit';
  else if(action==='deliver'&&captain&&['picked_up','in_transit'].includes(p.status)){
    if(p.code_attempts>=8)return bad('Too many incorrect attempts. Contact Admin.',429);
    if(!codeMatches(p.delivery_code_encrypted,body.code)){
      await db.query('UPDATE parcels SET code_attempts=code_attempts+1 WHERE id=$1',[id]);return bad('Incorrect delivery code.');
    }
    newStatus='delivered';addition.code_attempts=0;
  }else if(action==='cancel'&&(admin||customer)&&['requested','assigned','accepted'].includes(p.status)){
    reason=trim(body.reason,300);if(reason.length<3)return bad('Enter a cancellation reason.');newStatus='cancelled';addition.cancelled_reason=reason;
  }else if(action==='location'&&captain&&['assigned','accepted','picked_up','in_transit'].includes(p.status)){
    const lat=coords(body.lat,-90,90),lng=coords(body.lng,-180,180);
    if(lat===null||lng===null)return bad('Invalid GPS coordinates.');
    const changed=await db.query(`WITH tracked AS (
      UPDATE parcels SET captain_lat=$1,captain_lng=$2,location_updated_at=now()
      WHERE id=$3 AND captain_id=$4 AND status=$5 RETURNING captain_id
    ) UPDATE accounts a SET captain_lat=$1,captain_lng=$2,captain_location_at=now(),captain_gps_accuracy_m=NULL,captain_gps_measured_at=NULL
      FROM tracked WHERE a.id=tracked.captain_id`,[lat,lng,id,user.id,p.status]);
    return changed.rowCount?reply({ok:true}):bad('Parcel has changed; refresh.',409);
  }else if(action==='message'){
    const msg=trim(body.message,1000);
    if(!msg)return bad('Message cannot be blank.');
    await db.query('INSERT INTO parcel_messages(id,parcel_id,sender_id,message) VALUES($1,$2,$3,$4)',[randomUUID(),id,user.id,msg]);
    const targets=[p.customer_id,p.captain_id].filter(Boolean);
    if(admin){for(const target of targets)await alert(db,target,id,'New parcel support message for '+id);} else await alertAdmins(db,id,'New parcel support message for '+id);
    if(customer&&p.captain_id)await alert(db,p.captain_id,id,'New parcel message for '+id);
    if(captain)await alert(db,p.customer_id,id,'New parcel message for '+id);
    return reply({ok:true});
  }else if(action==='rate'&&customer&&p.status==='delivered'){
    const rating=number(body.rating,1,5),comment=trim(body.comment,400);
    if(!Number.isInteger(rating)||!p.captain_id)return bad('Choose 1 to 5 stars.');
    const saved=await db.query('INSERT INTO parcel_reviews(parcel_id,customer_id,captain_id,rating,comment) VALUES($1,$2,$3,$4,$5) ON CONFLICT (parcel_id) DO NOTHING',[id,user.id,p.captain_id,rating,comment]);
    if(!saved.rowCount)return bad('Already rated.',409);
    await notify(db,[p.captain_id],'parcel',id,'rated','Customer rated your delivery',`${rating} stars`);
    return reply({ok:true});
  }else if(action==='dispute'&&(customer||captain||admin)){
    const complaint=trim(body.reason,800);
    if(complaint.length<8)return bad('Describe the problem (at least 8 characters).');
    await db.query('INSERT INTO parcel_disputes(id,parcel_id,opened_by,reason) VALUES($1,$2,$3,$4)',[randomUUID(),id,user.id,complaint]);
    await alertAdmins(db,id,'New parcel dispute for '+id);
    return reply({ok:true});
  }else if(action==='resolve'&&admin){
    const resolution=trim(body.resolution,800),disputeId=trim(body.disputeId,36);
    if(resolution.length<3)return bad('Enter a resolution.');
    const change=await db.query("UPDATE parcel_disputes SET status='resolved',resolution=$1,resolved_at=now() WHERE id::text=$2 AND parcel_id=$3 AND status='open'",[resolution,disputeId,id]);
    if(!change.rowCount)return bad('Dispute already resolved.',409);
    return reply({ok:true});
  }else return bad('This action is not available at the current stage.',409);

  let update;
  if(action==='assign')update=await assignParcelManually(db,p,newCaptain);
  else if(action==='accept'||action==='deliver'){
    const client=await db.connect();
    try{
      await client.query('BEGIN');
      if(action==='accept')await client.query('SELECT pg_advisory_xact_lock($1)',[dispatchLock]);
      const {rows:[locked]}=await client.query('SELECT * FROM parcels WHERE id=$1 FOR UPDATE',[id]);
      update={rowCount:0};
      if(locked?.status===p.status&&locked.captain_id===user.id&&
        (action!=='accept'||!locked.offer_expires_at||new Date(locked.offer_expires_at).getTime()>Date.now())){
        const {rows:[account]}=await client.query(`SELECT parcel_pass_until,(status='active' AND captain_online
          AND captain_online_at>now()-interval '90 seconds' AND captain_live_check_at>now()-interval '24 hours'
          AND (suspended_until IS NULL OR suspended_until<=now())) AS available,
          captain_dues_allowed(captain_dues_blocked_at,captain_dues_due_at) AS dues_allowed
          FROM accounts WHERE id=$1 FOR UPDATE`,[user.id]);
        if(action==='accept'&&(!account?.available||!account.dues_allowed)){
          await client.query('ROLLBACK');
          return bad(account?.dues_allowed===false?captainDuesBlockedMessage:'Go online with a current verification photo before accepting a parcel.',409);
        }
        const commission=action==='accept'?bookingCommission(locked,account?.parcel_pass_until):locked.commission;
        update=await client.query(`UPDATE parcels SET status=$2,offer_expires_at=NULL,
          base_commission=COALESCE(base_commission,commission),commission=$3,
          code_attempts=CASE WHEN $2='delivered' THEN 0 ELSE code_attempts END,updated_at=now()
          WHERE id=$1 RETURNING id`,[id,newStatus,commission]);
        if(action==='deliver')await recordDeliveredParcel(client,locked);
      }
      await client.query('COMMIT');
    }catch(error){await client.query('ROLLBACK');throw error;}
    finally{client.release();}
  }else update=await db.query(`UPDATE parcels SET status=$1,captain_id=$2,offer_expires_at=NULL,cancelled_reason=COALESCE($3,cancelled_reason),code_attempts=CASE WHEN $4 THEN 0 ELSE code_attempts END,updated_at=now() WHERE id=$5 AND status=$6 AND captain_id IS NOT DISTINCT FROM $7 AND ($1<>'accepted' OR offer_expires_at IS NULL OR offer_expires_at>now()) RETURNING id`,
    [newStatus,newCaptain,addition.cancelled_reason||null,addition.code_attempts===0,id,p.status,p.captain_id]);
  if(!update.rowCount)return bad(action==='assign'?'Choose an approved, online and available Captain with the matching vehicle.':'Booking changed. Refresh and try again.',409);

  await event(db,id,user,newStatus,reason||action);
  const messages={assigned:'Captain assigned',accepted:'Captain accepted parcel',picked_up:'Parcel picked up',in_transit:'Parcel on the way',delivered:'Parcel delivered',cancelled:'Parcel cancelled'};
  const label=messages[newStatus]||'Parcel updated';
  await notify(db,[p.customer_id,newCaptain],'parcel',id,newStatus,label,reason||'');
  if(p.captain_id&&p.captain_id!==newCaptain)await notify(db,[p.captain_id],'parcel',id,'reassigned','Parcel reassigned','');
  await alert(db,p.customer_id,id,`Parcel ${id}: ${newStatus.replaceAll('_',' ')}.`);
  if(newCaptain)await alert(db,newCaptain,id,`Parcel ${id}: ${newStatus.replaceAll('_',' ')}.`);
  if(admin&&p.captain_id&&p.captain_id!==newCaptain)await alert(db,p.captain_id,id,`Parcel ${id} was reassigned.`);
  await alertAdmins(db,id,`Parcel ${id}: ${newStatus.replaceAll('_',' ')}.`);

  if(action==='decline')await dispatchParcels(db).catch(error=>console.error('Parcel dispatch',error.code||error.name));
  return reply({ok:true,status:newStatus});
}
async function extras(db,user,body){
  if(!okUser(user,'admin','customer','picker'))return bad('Sign in to continue.',401);
  const id=trim(body.id,30);
  const {rows:[p]}=await db.query('SELECT id,customer_id,captain_id FROM parcels WHERE id=$1',[id]);
  if(!p||!(user.role==='admin'||p.customer_id===user.id||p.captain_id===user.id))return bad('Parcel not found.',404);
  const {rows:messages}=await db.query('SELECT m.message,m.created_at,a.name,m.sender_id FROM parcel_messages m JOIN accounts a ON a.id=m.sender_id WHERE m.parcel_id=$1 ORDER BY m.created_at LIMIT 100',[id]);
  const {rows:timeline}=await db.query('SELECT status,detail,created_at FROM parcel_events WHERE parcel_id=$1 ORDER BY created_at',[id]);
  const {rows:[review]}=await db.query('SELECT rating,comment FROM parcel_reviews WHERE parcel_id=$1',[id]);
  return reply({messages,timeline,review});
}
async function adminSettings(db,user,body){
  if(!okUser(user,'admin'))return bad('Admin only.',403);
  const keys=['base_fare','included_km','per_km','medium_surcharge','priority_surcharge','bike_surcharge','auto_surcharge','tuktuk_surcharge','mini_truck_surcharge','big_truck_surcharge','commission_pct'];
  const ranges=[[1,10000],[1,20],[1,1000],[0,10000],[0,10000],[0,10000],[0,10000],[0,10000],[0,10000],[0,10000],[0,100]];
  const values=keys.map((key,i)=>number(body[key],...ranges[i]));
  if(values.some(v=>v===null||!Number.isInteger(v)))return bad('Enter valid integer pricing values.');
  await db.query(`UPDATE parcel_settings SET ${keys.map((k,i)=>k+'=$'+(i+1)).join(',')},updated_at=now() WHERE id=1`,values);
  return reply({ok:true});
}
async function markRead(db,user){
  if(!user)return bad('Sign in to continue.',401);
  await db.query('UPDATE parcel_notifications SET is_read=true WHERE account_id=$1',[user.id]);
  return reply({ok:true});
}
export async function handleParcelRequest(request,action,db=getDb()){
  const user=await loadUser(db,request);
  if(request.method==='GET'){
    if(action==='parcel-list')return listing(db,user);
    return bad('Unknown endpoint.',404);
  }
  if(request.method!=='POST'||!originOK(request)||!request.headers.get('content-type')?.startsWith('application/json'))return bad('Invalid request origin or type.',403);
  const raw=await request.text();
  if(raw.length>12000)return bad('Request too large.',413);
  let body;try{body=JSON.parse(raw);}catch{return bad('Invalid JSON.');}
  if(!body||Array.isArray(body)||typeof body!=='object')return bad('Invalid request.');
  if(action==='parcel-dispatch'){
    if(!okUser(user,'admin','customer','picker'))return bad('Sign in to continue.',401);
    if(!await withinLimit(db,request,'parcel-dispatch',90,user.id))return bad('Too many requests.',429);
    return reply({updated:(await dispatchParcels(db)).length});
  }
  if(action==='parcel-book')return create(db,user,body,request);
  if(action==='parcel-presence')return captainPresence(db,user,body,request);
  if(action==='parcel-action')return task(db,user,body,request);
  if(action==='parcel-details')return extras(db,user,body);
  if(action==='parcel-settings')return adminSettings(db,user,body);
  if(action==='parcel-read')return markRead(db,user);
  return bad('Unknown endpoint.',404);
}
