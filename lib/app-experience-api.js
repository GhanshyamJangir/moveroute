import {ratingTags} from '../public/lib/rating-feedback.js';
import {sendNativePush} from './native-push.js';
import {randomUUID} from 'node:crypto';
import {loadUser,trim} from './auth.js';

const respond=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'private, no-store'}});
const validUser=u=>u&&u.status==='active'&&['customer','picker','admin'].includes(u.role);

export async function notify(db,ids,service,bookingId,eventType,title,body='',{push=true}={}){
  const people=[...new Set(ids.filter(Boolean))];
  for(const person of people){
    await db.query(`INSERT INTO app_notifications(id,recipient_id,service,booking_id,event_type,title,body)
      VALUES($1,$2,$3,$4,$5,$6,$7)`,[randomUUID(),person,service,bookingId,eventType,title,body]);
  }
  if(push)await sendNativePush(db,people,title,body,{service,bookingId,eventType});
}

async function history(db,u){
  const customer=u.role==='customer',captain=u.role==='picker';
  if(!customer&&!captain)return respond({history:{rides:[],parcel:[],moves:[]}});
  const id=u.id;
  const {rows:rides}=await db.query(`SELECT r.id,r.status,r.vehicle_type,r.pickup_address AS pickup,r.drop_address AS destination,
    r.fare,r.created_at,r.customer_id,r.captain_id,
    (r.payment_status = 'collected') AS rating_ready,
    EXISTS(SELECT 1 FROM ride_reviews rr WHERE rr.ride_id=r.id AND rr.customer_id=$1) AS customer_rated,
    EXISTS(SELECT 1 FROM app_peer_reviews pr WHERE pr.service='rides' AND pr.booking_id=r.id AND pr.reviewer_id=$1) AS captain_rated
    FROM rides r WHERE r.archived_at IS NULL AND ${customer?'r.customer_id=$1':'r.captain_id=$1'}
    ORDER BY r.created_at DESC LIMIT 60`,[id]);
  const {rows:parcel}=await db.query(`SELECT p.id,p.status,p.vehicle_type,p.pickup_address AS pickup,p.drop_address AS destination,
    p.fare,p.created_at,p.customer_id,p.captain_id,
    EXISTS(SELECT 1 FROM parcel_reviews pr WHERE pr.parcel_id=p.id AND pr.customer_id=$1) AS customer_rated,
    EXISTS(SELECT 1 FROM app_peer_reviews rr WHERE rr.service='parcel' AND rr.booking_id=p.id AND rr.reviewer_id=$1) AS captain_rated
    FROM parcels p WHERE ${customer?'p.customer_id=$1':'p.captain_id=$1'}
    ORDER BY p.created_at DESC LIMIT 60`,[id]);
  const {rows:moves}=await db.query(`SELECT id,status,pickup,destination,created_at,move_date,quote AS fare
    FROM bookings WHERE ${customer?'customer_id=$1':'picker_id=$1'} ORDER BY created_at DESC LIMIT 60`,[id]);
  return respond({history:{rides,parcel,moves}});
}

export async function handleAppExperience(request,action,db){
  const u=await loadUser(db,request);
  if(!validUser(u))return respond({error:'Sign in first.'},401);
  if(request.method==='GET'){
    if(action==='app-notifications'){
      const {rows}=await db.query(`SELECT id,service,booking_id,event_type,title,body,created_at
        FROM app_notifications WHERE recipient_id=$1 AND is_read=false
        AND NOT ($2::text='customer' AND service='rides' AND event_type IN ('searching','offered','declined','expired'))
        ORDER BY created_at ASC LIMIT 20`,[u.id,u.role]);
      return respond({notifications:rows});
    }
    if(action==='app-history')return history(db,u);
    return respond({error:'Unknown action.'},404);
  }
  if(request.method!=='POST')return respond({error:'Method not allowed.'},405);
  const origin=request.headers.get('origin');
  const url=new URL(request.url);
  const trustedHost=process.env.VERCEL==='1'?(request.headers.get('x-forwarded-host')||request.headers.get('host')||url.host):url.host;
  let trustedOrigin=false;
  try{const supplied=new URL(origin);trustedOrigin=supplied.host===trustedHost&&supplied.protocol===(process.env.VERCEL==='1'?'https:':url.protocol);}catch{}
  if(!trustedOrigin||!request.headers.get('content-type')?.startsWith('application/json'))return respond({error:'Request blocked.'},403);
  let body;
  try{body=await request.json();}catch{return respond({error:'Invalid request.'},400);}
  if(action==='app-notification-read'){
    const id=trim(body.id,36);
    await db.query('UPDATE app_notifications SET is_read=true WHERE id::text=$1 AND recipient_id=$2',[id,u.id]);
    return respond({ok:true});
  }
  if(action==='app-peer-rating'){
    const service=trim(body.service,12),bookingId=trim(body.bookingId,32),comment=trim(body.comment,400);
    const rating=Number(body.rating);
    if(u.role!=='picker'||!['rides','parcel'].includes(service)||!Number.isInteger(rating)||rating<1||rating>5)return respond({error:'Invalid rating.'},422);
    const table=service==='rides'?'rides':'parcels';
    const state=service==='rides'?'completed':'delivered';
    const {rows:[b]}=await db.query(`SELECT id,customer_id,captain_id FROM ${table} WHERE id=$1 AND status=$2 AND captain_id=$3 ${service==='rides'?"AND payment_status='collected'":''}`,[bookingId,state,u.id]);
    if(!b)return respond({error:'Rating is only available after completion.'},409);
    const {rowCount}=await db.query(`INSERT INTO app_peer_reviews(service,booking_id,reviewer_id,reviewed_id,rating,comment,feedback_tags)
      VALUES($1,$2,$3,$4,$5,$6,$7) ON CONFLICT DO NOTHING`,[service,bookingId,u.id,b.customer_id,rating,comment,ratingTags(u.role,body.feedbackTags)]);
    if(!rowCount)return respond({error:'Rating already submitted.'},409);
    await notify(db,[b.customer_id],service,bookingId,'rated','Captain rated your trip',`${rating} stars`);
    return respond({ok:true});
  }
  return respond({error:'Unknown action.'},404);
}
