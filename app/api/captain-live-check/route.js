import {getDb} from '../../../lib/db.js';
import {loadUser,withinLimit} from '../../../lib/auth.js';
export const runtime='nodejs';
export const dynamic='force-dynamic';
const result=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store'}});
const authorized=user=>user?.role==='picker'&&user.status==='active';
function safeOrigin(request){
  const origin=request.headers.get('origin');if(!origin)return false;
  try{
    const actual=new URL(request.url),source=new URL(origin);
    const host=process.env.VERCEL==='1'?(request.headers.get('x-forwarded-host')||request.headers.get('host')):actual.host;
    return source.host===host&&source.protocol===(process.env.VERCEL==='1'?'https:':actual.protocol);
  }catch{return false;}
}
const hasJpeg=b=>b.length>3&&b[0]===255&&b[1]===216&&b[2]===255;
const hasPng=b=>b.length>8&&b.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]));
const hasWebp=b=>b.length>12&&b.toString('ascii',0,4)==='RIFF'&&b.toString('ascii',8,12)==='WEBP';
export async function GET(request){
  try{
    const db=getDb(),user=await loadUser(db,request);
    if(!authorized(user))return result({error:'Captain sign in required'},403);
    const {rows:[state]}=await db.query("SELECT captain_live_check_at FROM accounts WHERE id=$1 AND role='picker'",[user.id]);
    const taken=state?.captain_live_check_at?new Date(state.captain_live_check_at).getTime():0;
    const expiresAt=taken?taken+86400000:0;
    return result({verified:expiresAt>Date.now(),expiresAt:expiresAt?new Date(expiresAt).toISOString():null});
  }catch(error){console.error('captain live check get',error.code||error.message);return result({error:'Could not check photo status'},503);}
}
export async function POST(request){
  try{
    if(!safeOrigin(request))return result({error:'Invalid request origin'},403);
    const db=getDb(),user=await loadUser(db,request);
    if(!authorized(user))return result({error:'Captain sign in required'},403);
    if(!await withinLimit(db,request,'captain-live-photo',12,user.id))return result({error:'Too many photo attempts'},429);
    const limit=1_000_000;
    const declared=Number(request.headers.get('content-length')||0);
    if(declared>limit+15000)return result({error:'Photo must be smaller than 1 MB'},413);
    const data=await request.formData();const photo=data.get('photo');
    if(!(photo instanceof File)||photo.size<2000||photo.size>limit)return result({error:'Take a clear face photo under 1 MB'},400);
    if(!['image/jpeg','image/png','image/webp'].includes(photo.type))return result({error:'Photo must be JPG, PNG or WebP'},400);
    const bytes=Buffer.from(await photo.arrayBuffer());
    const valid=photo.type==='image/jpeg'?hasJpeg(bytes):photo.type==='image/png'?hasPng(bytes):hasWebp(bytes);
    if(!valid)return result({error:'Invalid photo file'},400);
    await db.query('UPDATE accounts SET captain_live_check_at=now(),captain_live_check_photo=$1,captain_live_check_photo_type=$2 WHERE id=$3 AND role=\'picker\' AND status=\'active\'',[bytes,photo.type,user.id]);
    return result({ok:true,expiresAt:new Date(Date.now()+86400000).toISOString()});
  }catch(error){console.error('captain live check post',error.code||error.message);return result({error:'Could not save photo'},503);}
}
