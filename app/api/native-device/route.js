import {getDb} from '../../../lib/db.js';
import {loadUser} from '../../../lib/auth.js';
export const runtime='nodejs';
export const dynamic='force-dynamic';
const result=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store'}});
// Private diagnostics: never return Firebase secrets, registration tokens or account IDs.
export async function GET(request){
  try{
    const db=getDb(),user=await loadUser(db,request);
    if(!user||user.status!=='active'||!['picker','customer'].includes(user.role))return result({error:'Please sign in'},401);
    const {rows:[row]}=await db.query('SELECT count(*)::int AS count FROM native_device_tokens WHERE account_id=$1 AND device_role=$2',[String(user.id),user.role]);
    let firebaseConfigured=false;
    try{
      const config=JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT_JSON||'null');
      firebaseConfigured=Boolean(config?.project_id&&config?.client_email&&config?.private_key);
    }catch{}
    return result({firebaseConfigured,registeredDevices:Number(row?.count)||0});
  }catch(error){console.error('Native device status:',error.code||error.name);return result({error:'Could not check notifications'},503);}
}
export async function POST(request){
  try{
    const url=new URL(request.url);
    const origin=request.headers.get('origin');
    const expected=process.env.PUBLIC_BASE_URL?new URL(process.env.PUBLIC_BASE_URL).origin:url.origin;
    if(origin!==expected)return result({error:'Invalid origin'},403);
    if(!request.headers.get('content-type')?.startsWith('application/json'))return result({error:'Invalid content type'},415);
    const db=getDb();
    const user=await loadUser(db,request);
    if(!user||user.status!=='active'||!['picker','customer'].includes(user.role))return result({error:'Please sign in'},401);
    const body=await request.json();
    const token=String(body.token||'');
    const action=String(body.action||'register');
    if(token.length<40||token.length>4096||!/^[A-Za-z0-9:_\-]+$/.test(token))return result({error:'Invalid device token'},422);
    if(action==='remove'){
      await db.query('DELETE FROM native_device_tokens WHERE account_id=$1 AND token=$2',[String(user.id),token]);
    }else if(action==='register'){
      await db.query(`INSERT INTO native_device_tokens(token,account_id,device_role,platform)
       VALUES($1,$2,$3,'android') ON CONFLICT(token) DO UPDATE SET account_id=EXCLUDED.account_id,device_role=EXCLUDED.device_role,updated_at=now()`,[token,String(user.id),user.role]);
    }else return result({error:'Unknown action'},422);
    return result({ok:true});
  }catch(error){console.error('Native device registration:',error.code||error.name);return result({error:'Could not save device'},503);}
}
