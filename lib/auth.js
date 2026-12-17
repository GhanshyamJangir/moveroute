import { randomBytes, createHash, timingSafeEqual, scrypt } from "node:crypto";
import { promisify } from "node:util";

const derive = promisify(scrypt);
const dummyHash = "00000000000000000000000000000000:" + "00".repeat(64);
const cookieName = "moveroute_session";
const sessionSeconds = 60 * 60 * 24 * 7;

export const trim = (value,length=120) => typeof value==="string" ? value.trim().slice(0,length) : "";
export const validEmail = email => email.length<=254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
export const validPassword = value => typeof value==="string" && value.length>=10 && value.length<=128;
export const normalizePhone = phone => trim(phone,24).replace(/^\+91[ -]?/,"").replace(/[ -]/g,"");
export const validPhone = phone => /^[6-9][0-9]{9}$/.test(phone);
const sha = token => createHash("sha256").update(token).digest("hex");
const sessionToken = request => request.headers.get("cookie")?.match(/(?:^|;\s*)moveroute_session=([a-f0-9]{64})(?:;|$)/)?.[1];

export async function hashPassword(password) {
  const salt = randomBytes(16).toString("hex");
  const key = await derive(password,salt,64);
  return salt+":"+key.toString("hex");
}
export async function checkPassword(password,stored) {
  const [salt,expected] = (stored||dummyHash).split(":");
  const actual = await derive(password,salt,64);
  return timingSafeEqual(actual,Buffer.from(expected,"hex")) && !!stored;
}
export async function loadUser(db,request) {
  const token=sessionToken(request);
  if (!token) return null;
  const {rows:[account]}=await db.query(
    "SELECT a.id,a.role,CASE WHEN a.role='picker' AND a.suspended_until>now() THEN 'suspended' ELSE a.status END AS status,a.name,a.email,a.phone,a.city FROM sessions s JOIN accounts a ON a.id=s.account_id WHERE s.token_hash=$1 AND s.expires_at > now() AND a.status<>'disabled'",
    [sha(token)]
  );
  return account||null;
}
function cookie(request,token,ttl) {
  const secure=process.env.VERCEL==="1" || new URL(request.url).protocol==="https:";
  return cookieName+"="+token+"; Path=/; HttpOnly; SameSite=Lax; Max-Age="+ttl+(secure?"; Secure":"");
}
export async function createSession(db,request,accountId) {
  const token=randomBytes(32).toString("hex");
  await db.query("INSERT INTO sessions (token_hash,account_id,expires_at) VALUES ($1,$2,$3)",[sha(token),accountId,new Date(Date.now()+sessionSeconds*1000)]);
  const prior=sessionToken(request);
  if(prior) await db.query("DELETE FROM sessions WHERE token_hash=$1",[sha(prior)]);
  return cookie(request,token,sessionSeconds);
}
export async function endSession(db,request) {
  const token=sessionToken(request);
  if(token) await db.query("DELETE FROM sessions WHERE token_hash=$1",[sha(token)]);
  return cookie(request,"",0);
}
export async function withinLimit(db,request,scope,limit,subject="") {
  const ip=(request.headers.get("x-vercel-forwarded-for")||"local").split(",")[0].trim().slice(0,128);
  const windowMs=15*60*1000;
  const bucket=Math.floor(Date.now()/windowMs);
  const key=sha(scope+"|"+ip+"|"+subject+"|"+bucket);
  const {rows:[result]}=await db.query(
    "INSERT INTO request_limits (throttle_key,hits,expires_at) VALUES ($1,1,$2) ON CONFLICT (throttle_key) DO UPDATE SET hits=request_limits.hits+1 RETURNING hits",
    [key,new Date((bucket+1)*windowMs)]
  );
  if (result.hits===1) {
    await db.query("DELETE FROM request_limits WHERE expires_at<now()");
    await db.query("DELETE FROM sessions WHERE expires_at<now()");
  }
  return result.hits<=limit;
}
