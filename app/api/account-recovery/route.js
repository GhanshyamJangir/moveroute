import {randomUUID,randomInt,randomBytes,scrypt as scryptCallback,timingSafeEqual} from 'node:crypto';
import {promisify} from 'node:util';
import {getDb} from '../../../lib/db.js';
import {hashPassword,validEmail,validPassword,withinLimit,trim} from '../../../lib/auth.js';
import {sendEmail} from '../../../lib/mailer.js';
export const runtime='nodejs';
export const dynamic='force-dynamic';
const scrypt=promisify(scryptCallback);
const json=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store'}});
const fail=(message,status=400)=>json({error:message},status);
const generic='If this email is registered, a verification code has been sent.';
function sameOrigin(request){const origin=request.headers.get('origin');if(!origin)return false;try {return new URL(origin).host===new URL(request.url).host;}catch{return false;}}
const roles=new Set(['customer','picker']);
async function otpHash(code,salt){return (await scrypt(code,salt,64)).toString('hex');}
export async function POST(request){
  if(!sameOrigin(request)||!request.headers.get('content-type')?.startsWith('application/json'))return fail('Invalid request.',403);
  const raw=await request.text();if(raw.length>2500)return fail('Request too large.',413);
  let body;try{body=JSON.parse(raw);}catch{return fail('Invalid request.');}
  const action=trim(body?.action,20),email=trim(body?.email,254).toLowerCase(),role=trim(body?.role,20);
  if(!roles.has(role)||!validEmail(email))return fail('Enter a valid email address.',422);
  const db=getDb();
  if(action==='request'){
    if(!await withinLimit(db,request,'password-recovery-ip',8))return fail('Too many requests. Please try again later.',429);
    if(!await withinLimit(db,request,'password-recovery-email',3,role+':'+email))return fail('Too many requests. Please try again later.',429);
    const {rows:[account]}=await db.query("SELECT id,email FROM accounts WHERE role=$1 AND lower(email)=$2 AND status<>'disabled'",[role,email]);
    if(!account)return json({message:generic});
    const otp=String(randomInt(0,1000000)).padStart(6,'0');
    const salt=randomBytes(24).toString('hex');const id=randomUUID();
    await db.query('DELETE FROM password_reset_challenges WHERE account_id=$1',[account.id]);
    await db.query('INSERT INTO password_reset_challenges(id,account_id,otp_hash,otp_salt,expires_at) VALUES($1,$2,$3,$4,now()+interval \'10 minutes\')',[id,account.id,await otpHash(otp,salt),salt]);
    const sent=await sendEmail({to:account.email,subject:'MoveRoute password reset code',lines:[`Your verification code is ${otp}.`,'Expires in 10 minutes. Do not share it.','If you did not request this, ignore this email.']});
    if(!sent){await db.query('DELETE FROM password_reset_challenges WHERE id=$1',[id]);return fail('Email delivery is unavailable. Please try again later.',503);}
    return json({message:generic,challengeId:id});
  }
  if(action==='confirm'){
    if(!await withinLimit(db,request,'password-recovery-verify',15,role+':'+email))return fail('Too many attempts. Try again later.',429);
    const challengeId=trim(body?.challengeId,36),otp=trim(body?.otp,6),password=body?.password;
    if(!/^[a-f0-9-]{36}$/i.test(challengeId)||!/^[0-9]{6}$/.test(otp)||!validPassword(password))return fail('Enter the 6-digit code and a password of at least 10 characters.',422);
    const {rows:[c]}=await db.query(`UPDATE password_reset_challenges p SET attempts=attempts+1
      FROM accounts a WHERE p.id=$1 AND p.account_id=a.id AND a.role=$2 AND lower(a.email)=$3
      AND p.expires_at>now() AND p.attempts<5 AND a.status<>'disabled'
      RETURNING p.id,p.account_id,p.otp_hash,p.otp_salt`,[challengeId,role,email]);
    if(!c)return fail('Code expired or too many attempts. Request a new code.',400);
    const calculated=await otpHash(otp,c.otp_salt);
    if(!timingSafeEqual(Buffer.from(calculated,'hex'),Buffer.from(c.otp_hash,'hex')))return fail('Incorrect code. Please try again.',400);
    await db.query('UPDATE accounts SET password_hash=$1 WHERE id=$2',[await hashPassword(password),c.account_id]);
    await db.query('DELETE FROM sessions WHERE account_id=$1',[c.account_id]);
    await db.query('DELETE FROM password_reset_challenges WHERE account_id=$1',[c.account_id]);
    return json({ok:true,message:'Password updated. Sign in again.'});
  }
  return fail('Invalid request.',400);
}
