import {getDb} from '../../../lib/db.js';
import {loadUser} from '../../../lib/auth.js';

export const runtime='nodejs';
export const dynamic='force-dynamic';

const json=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'private, no-store'}});
const error=(message,status=422)=>json({error:message},status);
const validUpi=id=>typeof id==='string'&&id.length>=5&&id.length<=100&&/^[A-Za-z0-9._-]{2,70}@[A-Za-z0-9.-]{2,30}$/.test(id);
const allowedMime=new Set(['image/png','image/jpeg','image/webp']);
function actualMime(buffer){
  if(buffer.length>=8&&buffer.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])))return 'image/png';
  if(buffer.length>=3&&buffer.subarray(0,3).equals(Buffer.from([255,216,255])))return 'image/jpeg';
  if(buffer.length>=12&&buffer.subarray(0,4).toString('ascii')==='RIFF'&&buffer.subarray(8,12).toString('ascii')==='WEBP')return 'image/webp';
  return null;
}
function sameOrigin(request){
  const origin=request.headers.get('origin');
  if(!origin)return false;
  try{
    const src=new URL(origin),url=new URL(request.url);
    const host=process.env.VERCEL==='1'?(request.headers.get('x-forwarded-host')||request.headers.get('host')):url.host;
    return src.host===host&&src.protocol===(process.env.VERCEL==='1'?'https:':url.protocol);
  }catch{return false;}
}
async function captainUser(request){
  const db=getDb();
  const user=await loadUser(db,request);
  return {db,user};
}
export async function GET(){return error('Cash only.',410)}
export const POST=GET;
