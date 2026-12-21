import {createHmac,randomBytes,randomInt,timingSafeEqual} from 'node:crypto';
import {withinLimit,validPhone,normalizePhone} from './auth.js';
function mac(scope,...values){
 const secret=process.env.MOVEROUTE_OTP_SECRET||process.env.PARCEL_CODE_SECRET;
 if(!secret||secret.length<32)throw Error('Missing OTP key');
 return createHmac('sha256',secret).update(JSON.stringify([scope,...values])).digest();
}
// The database stores only a random nonce and keyed verifier. Arrival starts the time window.
export function issueRide(id){
 const salt=randomBytes(24).toString('hex');
 return 'mr2:'+salt+':'+mac('ride',id,salt).toString('hex');
}
export function rideCode(row,now=Date.now()){
 if(!['accepted','arrived'].includes(row.status)||Number(row.code_attempts)>=5)return null;
 const [,salt,check]=row.pickup_code_encrypted.split(':');
 if(!check||check.length!==64||!timingSafeEqual(mac('ride',row.id,salt),Buffer.from(check,'hex')))return null;
 const elapsed=row.status==='arrived'?now-Date.parse(row.pickup_arrived_at):0;
 if(!Number.isFinite(elapsed))return null;
 const window=Math.floor(Math.max(0,elapsed)/900000);
 return String(100000+mac('display',row.id,salt,window).readUIntBE(0,6)%900000);
}
export function matchesRide(row,code){
 const expected=rideCode(row);
 return !!expected&&typeof code==='string'&&/^\d{6}$/.test(code)&&timingSafeEqual(Buffer.from(expected),Buffer.from(code));
}
export const smsEnabled=()=>process.env.MR_SMS_REQUIRED==='true';
export async function sendSms(db,request,body){
 const phone=normalizePhone(body.phone), panel=body.role,purpose=body.purpose;
 if(!smsEnabled()||!validPhone(phone)||!['customer','picker'].includes(panel)||!['login','register'].includes(purpose))return false;
 if(!await withinLimit(db,request,'sms',10)||!await withinLimit(db,request,'sms-phone',3,phone))return false;
 const url=process.env.MR_SMS_URL,token=process.env.MR_SMS_TOKEN;
 if(!url?.startsWith('https://')||!token)return false;
 const id=crypto.randomUUID(),code=String(randomInt(100000,1000000));
 const client=await db.connect();
 try{
  await client.query('BEGIN');
  await client.query('SELECT pg_advisory_xact_lock(hashtext($1))',[phone]);
  await client.query('UPDATE ridego.challenges SET revoked_at=now() WHERE phone=$1 AND panel=$2 AND purpose=$3 AND consumed_at IS NULL AND revoked_at IS NULL',[phone,panel,purpose]);
  await client.query("INSERT INTO ridego.challenges(id,phone,panel,purpose,digest,expires_at) VALUES($1,$2,$3,$4,$5,now()+interval '5 minutes')",[id,phone,panel,purpose,mac('mobile',id,phone,panel,purpose,code)]);
  await client.query('COMMIT');
 }catch(e){await client.query('ROLLBACK');throw e}finally{client.release()}
 const res=await fetch(url,{method:'POST',redirect:'error',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({to:'+91'+phone,code,purpose}),signal:AbortSignal.timeout(9000)}).catch(()=>null);
 return !!res?.ok;
}
export async function verifySms(db,phone,panel,purpose,code){
 if(!smsEnabled()||panel==='admin')return true;
 if(typeof code!=='string'||!/^\d{6}$/.test(code))return false;
 const {rows:[item]}=await db.query('SELECT id FROM ridego.challenges WHERE phone=$1 AND panel=$2 AND purpose=$3 AND consumed_at IS NULL AND revoked_at IS NULL AND expires_at>now() AND attempts<5',[phone,panel,purpose]);
 if(!item)return false;
 const result=await db.query('UPDATE ridego.challenges SET consumed_at=CASE WHEN digest=$2 THEN now() END, attempts=attempts+CASE WHEN digest=$2 THEN 0 ELSE 1 END WHERE id=$1 AND consumed_at IS NULL AND revoked_at IS NULL AND expires_at>now() AND attempts<5 RETURNING consumed_at',[item.id,mac('mobile',item.id,phone,panel,purpose,code)]);
 return !!result.rows[0]?.consumed_at;
}
