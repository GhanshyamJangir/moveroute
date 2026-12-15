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
export async function GET(request){
  try{
    const {db,user}=await captainUser(request);
    if(user?.role!=='picker'||user.status!=='active')return error('Captain login required.',401);
    const {rows:[p]}=await db.query('SELECT upi_id, qr_mime, qr_image FROM captain_payment_profiles WHERE captain_id=$1',[user.id]);
    if(new URL(request.url).searchParams.get('image')==='1'){
      if(!p)return error('QR not configured.',404);
      return new Response(p.qr_image,{status:200,headers:{'Content-Type':p.qr_mime,'Content-Disposition':'inline','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});
    }
    return json({upiId:p?.upi_id||'',hasQr:Boolean(p?.qr_image)});
  }catch(e){console.error('Captain UPI read:',e.code||e.name);return error('Payment profile unavailable. Run migration.',503);}
}
export async function POST(request){
  try{
    const {db,user}=await captainUser(request);
    if(user?.role!=='picker'||user.status!=='active')return error('Captain login required.',401);
    if(!sameOrigin(request)||!request.headers.get('content-type')?.startsWith('application/json'))return error('Invalid request.',403);
    const raw=await request.text();
    if(raw.length>1500000)return error('QR must be under 1 MB.',413);
    let body;try{body=JSON.parse(raw);}catch{return error('Invalid payment details.');}
    const upiId=String(body?.upiId||'').trim();
    if(!validUpi(upiId))return error('Enter a valid UPI ID, e.g. name@bank.');
    if(!body.qrBase64){
      const edited=await db.query('UPDATE captain_payment_profiles SET upi_id=$1,updated_at=now() WHERE captain_id=$2 RETURNING captain_id',[upiId,user.id]);
      if(!edited.rowCount)return error('Upload your QR code first.');
      return json({ok:true,upiId,hasQr:true});
    }
    const mime=String(body?.qrMime||'');
    if(!allowedMime.has(mime))return error('Upload PNG, JPG or WebP QR.');
    if(typeof body.qrBase64!=='string'||!/^[A-Za-z0-9+/]+={0,2}$/.test(body.qrBase64))return error('Upload a valid QR image.');
    const bytes=Buffer.from(body.qrBase64,'base64');
    if(bytes.length<100||bytes.length>1000000||actualMime(bytes)!==mime)return error('QR image invalid or larger than 1 MB.');
    await db.query(`INSERT INTO captain_payment_profiles(captain_id,upi_id,qr_image,qr_mime) VALUES($1,$2,$3,$4)
       ON CONFLICT(captain_id) DO UPDATE SET upi_id=excluded.upi_id, qr_image=excluded.qr_image, qr_mime=excluded.qr_mime, updated_at=now()`,[user.id,upiId,bytes,mime]);
    return json({ok:true,upiId,hasQr:true});
  }catch(e){console.error('Captain UPI save:',e.code||e.name);return error('Could not save payment profile.',503);}
}
