import {createHash,randomBytes,randomUUID} from 'node:crypto';
import {getDb} from './db.js';
import {loadUser,withinLimit} from './auth.js';
import {notify} from './app-experience-api.js';
import {sendToAdmins} from './mailer.js';

const json=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
const hash=t=>createHash('sha256').update(t).digest('hex');
const allowedStatus=['accepted','arrived','in_progress'];
function safeOrigin(request){
  const origin=request.headers.get('origin');
  if(!origin)return false;
  try{const a=new URL(origin),b=new URL(request.url),host=process.env.VERCEL==='1'?(request.headers.get('x-forwarded-host')||b.host):b.host;
    return a.host===host&&a.protocol===(process.env.VERCEL==='1'?'https:':b.protocol);}catch{return false;}
}
async function authorizedRide(db,id,u){
  if(!/^RD-[0-9A-F]{16}$/.test(id||''))return null;
  const {rows:[r]}=await db.query('SELECT id,status,customer_id,captain_id FROM rides WHERE id=$1',[id]);
  return r&&(r.customer_id===u.id||r.captain_id===u.id)?r:null;
}
export async function rideSafetyAction(request){
  const db=getDb(),u=await loadUser(db,request);
  if(!u||u.status!=='active'||!['picker','customer'].includes(u.role))return json({error:'Sign in first.'},401);
  if(request.method!=='POST'||!safeOrigin(request)||!request.headers.get('content-type')?.startsWith('application/json'))return json({error:'Request not allowed.'},403);
  let body;try{body=await request.json();}catch{return json({error:'Invalid request.'},400);}
  const r=await authorizedRide(db,body?.rideId,u);
  if(!r)return json({error:'Ride not found.'},404);
  if(!allowedStatus.includes(r.status))return json({error:'Available during an active ride only.'},409);
  if(body.action==='share'){
    if(!await withinLimit(db,request,'ride-share',20,u.id))return json({error:'Too many requests.'},429);
    const token=randomBytes(32).toString('hex');
    await db.query(`INSERT INTO ride_share_links(token_hash,ride_id,created_by,expires_at)
      VALUES($1,$2,$3,now()+interval '6 hours')`,[hash(token),r.id,u.id]);
    // The secret token is shown only once, to the authorized ride participant.
    return json({url:new URL('/trip/'+token,request.url).toString()});
  }
  if(body.action==='sos'){
    if(!await withinLimit(db,request,'ride-sos',8,u.id))return json({error:'Too many requests.'},429);
    const {rows:[recent]}=await db.query(`SELECT id FROM ride_sos_alerts WHERE actor_id=$1 AND ride_id=$2 AND created_at>now()-interval '60 seconds' LIMIT 1`,[u.id,r.id]);
    if(recent)return json({error:'SOS alert already sent recently.'},429);
    const lat=typeof body.lat==='number'&&Number.isFinite(body.lat)&&Math.abs(body.lat)<=90?body.lat:null;
    const lng=typeof body.lng==='number'&&Number.isFinite(body.lng)&&Math.abs(body.lng)<=180?body.lng:null;
    await db.query('INSERT INTO ride_sos_alerts(id,ride_id,actor_id,latitude,longitude) VALUES($1,$2,$3,$4,$5)',[randomUUID(),r.id,u.id,lat,lng]);
    const {rows:admins}=await db.query("SELECT id FROM accounts WHERE role='admin' AND status='active'");
    await notify(db,admins.map(a=>a.id),'rides',r.id,'sos','SOS alert',`Emergency alert for ride ${r.id}.`);
    await notify(db,[r.customer_id,r.captain_id],'rides',r.id,'sos','Emergency alert','SOS was reported for this trip.');
    // Email is best effort: the SOS database record/notification has already been saved.
    try{await sendToAdmins(db,{subject:'URGENT MoveRoute SOS - '+r.id,lines:[`Ride: ${r.id}`,`Reporter: ${u.role}`,`Location: ${lat===null?'Unavailable':lat+', '+lng}`,'Review in Admin immediately. This is not an emergency dispatch service.'],actionPath:'/main'});}catch(error){console.error('SOS email delivery failed:',error.name);}
    return json({ok:true});
  }
  return json({error:'Unknown action.'},400);
}
export async function publicRideShare(request,token){
  if(!/^[a-f0-9]{64}$/.test(token||''))return json({error:'Not found.'},404);
  const db=getDb();
  const {rows:[r]}=await db.query(`SELECT r.status,r.vehicle_type,r.pickup_address,r.drop_address,
    a.captain_lat,a.captain_lng,a.captain_location_at
    FROM ride_share_links l JOIN rides r ON r.id=l.ride_id
    LEFT JOIN accounts a ON a.id=r.captain_id AND a.status='active' AND a.role='picker'
      AND (a.captain_online OR NOT captain_dues_allowed(a.captain_dues_blocked_at,a.captain_dues_due_at))
    WHERE l.token_hash=$1 AND l.revoked_at IS NULL AND l.expires_at>now()`,[hash(token)]);
  if(!r)return json({error:'Link expired or unavailable.'},404);
  // Never expose contact, OTP, account IDs, or precise positions after the trip.
  const active=allowedStatus.includes(r.status);
  const recent=r.captain_location_at&&Date.now()-new Date(r.captain_location_at).getTime()<120000;
  return json({status:r.status,vehicle:r.vehicle_type,pickup:r.pickup_address,destination:r.drop_address,
    location:active&&recent&&r.captain_lat!=null&&r.captain_lng!=null?{lat:r.captain_lat,lng:r.captain_lng,updatedAt:r.captain_location_at}:null});
}
