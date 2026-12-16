import {randomUUID} from 'node:crypto';
import {getDb} from '../../../lib/db.js';
import {loadUser,withinLimit} from '../../../lib/auth.js';
import {rideContactStatuses} from '../../../lib/ride-policy.js';
export const runtime='nodejs';
export const dynamic='force-dynamic';
const output=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store'}});
const activeRole=user=>user?.status==='active'&&['customer','picker'].includes(user.role);
function validOrigin(req){
 const origin=req.headers.get('origin');if(!origin)return false;
 try{const from=new URL(origin),to=new URL(req.url),host=process.env.VERCEL==='1'?(req.headers.get('x-forwarded-host')||req.headers.get('host')):to.host;
 return from.host===host&&from.protocol===(process.env.VERCEL==='1'?'https:':to.protocol);
 }catch{return false;}
}
async function ride(db,id,user){
 const {rows:[r]}=await db.query(`SELECT r.id,r.status,r.customer_id,r.captain_id,
 c.name AS customer_name,c.phone AS customer_phone,
 k.name AS captain_name,k.phone AS captain_phone
 FROM rides r JOIN accounts c ON c.id=r.customer_id
 LEFT JOIN accounts k ON k.id=r.captain_id WHERE r.id=$1`,[id]);
 if(!r)return null;
 if(user.role==='customer'&&r.customer_id!==user.id)return null;
 if(user.role==='picker'&&r.captain_id!==user.id)return null;
 return r;
}
function details(r,user){
 const captain=user.role==='picker',connected=rideContactStatuses.includes(r.status);
 return {rideId:r.id,status:r.status,peerName:captain?r.customer_name:r.captain_name||'',
 peerPhone:connected?(captain?r.customer_phone:r.captain_phone)||'':null,
 canChat:connected,canCall:connected};
}
export async function GET(request){
 try{
 const db=getDb(),user=await loadUser(db,request);
 if(!activeRole(user))return output({error:'Sign in required'},401);
 const id=new URL(request.url).searchParams.get('rideId')||'';
 if(!/^[A-Za-z0-9-]{8,64}$/.test(id))return output({error:'Invalid ride ID'},400);
 const r=await ride(db,id,user);if(!r)return output({error:'Ride not found'},404);
 const info=details(r,user);
 if(!info.canChat)return output({...info,messages:[]});
 const {rows}=await db.query(`SELECT m.id,m.sender_id,m.message,m.created_at,a.name AS sender_name
 FROM ride_peer_messages m JOIN accounts a ON a.id=m.sender_id
 WHERE m.ride_id=$1 ORDER BY m.created_at DESC LIMIT 80`,[id]);
 return output({...info,messages:rows.reverse().map(m=>({id:m.id,own:m.sender_id===user.id,
 name:m.sender_name,text:m.message,createdAt:m.created_at}))});
 }catch(error){console.error('ride peer chat read',error.code||error.message);return output({error:'Chat temporarily unavailable'},503);}
}
export async function POST(request){
 try{
 if(!validOrigin(request)||!request.headers.get('content-type')?.startsWith('application/json'))return output({error:'Invalid request origin'},403);
 const db=getDb(),user=await loadUser(db,request);
 if(!activeRole(user))return output({error:'Sign in required'},401);
 const raw=await request.text();if(raw.length>2048)return output({error:'Message too long'},413);
 let body;try{body=JSON.parse(raw);}catch{return output({error:'Invalid message'},400);}
 const id=String(body.rideId||'');const message=String(body.message||'').trim();
 if(!/^[A-Za-z0-9-]{8,64}$/.test(id)||!message||message.length>500)return output({error:'Enter a message of 1-500 characters'},400);
 const r=await ride(db,id,user);if(!r)return output({error:'Ride not found'},404);
 if(!rideContactStatuses.includes(r.status))return output({error:'Chat is available between acceptance and ride start'},403);
 if(!await withinLimit(db,request,'ride-peer-chat',100,user.id))return output({error:'Too many messages. Try again later'},429);
 const {rowCount}=await db.query(`INSERT INTO ride_peer_messages(id,ride_id,sender_id,message)
 SELECT $1,r.id,$3,$4 FROM rides r
 WHERE r.id=$2 AND r.status=ANY($5::text[]) AND r.customer_id=$6 AND r.captain_id=$7
 FOR SHARE OF r`,[randomUUID(),id,user.id,message,rideContactStatuses,r.customer_id,r.captain_id]);
 if(!rowCount)return output({error:'Chat is closed for this ride'},403);
 return output({ok:true});
 }catch(error){console.error('ride peer chat send',error.code||error.message);return output({error:'Message could not be sent'},503);}
}
