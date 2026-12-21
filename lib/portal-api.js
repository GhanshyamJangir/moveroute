import {cashReport} from './bike-finance.js';

import {adminPayouts,captainCashout} from './captain-payouts.js';
import {accountDeletion} from './account-deletion.js';
import {canHandleMoves} from '../public/lib/move-eligibility.js';
import {walletInfo,payFromBalance,createCheckout,verifyCheckout,checkoutStatus} from './ride-settlement.js';
import {adminAccountList,adminManage,captainProfile,liveTripPosition} from './captain-operations.js';
import {handleAppExperience,notify} from './app-experience-api.js';
import {handleRideRequest} from "./ride-api.js";
import {handleParcelRequest} from "./parcel-api.js";
import {randomUUID,randomBytes,createHash} from "node:crypto";
import {getDb} from "./db.js";
import {checkPassword,createSession,endSession,hashPassword,loadUser,normalizePhone,trim,validEmail,validPassword,validPhone,withinLimit} from "./auth.js";
import {getEstimate,sizes,slots,steps} from "../public/rates.js";

const rolePaths={admin:"/main",customer:"/customer",picker:"/picker"};
const json = (body,status=200,headers={})=>Response.json(body,{status,headers:{"Cache-Control":"no-store",...headers}});
const fail = (message,status=400)=>json({error:message},status);
const authFail = ()=>fail("Sign in to continue.",401);
const activeRole = (user,...roles)=>user?.status==="active" && roles.includes(user.role);
const today = ()=>new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Kolkata",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
const dateValid = date=>/^\d{4}-\d{2}-\d{2}$/.test(date) &&
  Number.isFinite(Date.parse(date+"T00:00:00Z")) && new Date(date+"T00:00:00Z").toISOString().slice(0,10)===date;
const uuid = id=>/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(id);
const sendSession = async(db,request,user)=>json(
  {user:{id:user.id,name:user.name,role:user.role,status:user.status},redirect:rolePaths[user.role]},
  200,{"Set-Cookie":await createSession(db,request,user.id)}
);

/* DEVICE_ROLE_LOCK */
// Best effort: Android ID is signing-key-scoped; client IDs are not tamperproof.
async function claimNativeRole(db,raw,role,accountId){
  if(role!=='customer'&&role!=='picker')return true;
  if(typeof raw!=='string'||!/^[a-zA-Z0-9._:-]{8,160}$/.test(raw))return true;
  const deviceHash=createHash('sha256').update('MoveRoute.native.v1:'+raw).digest('hex');
  const {rows}=await db.query(
    'INSERT INTO native_device_role_locks(device_hash,role,account_id) VALUES($1,$2,$3) '+
    'ON CONFLICT(device_hash) DO UPDATE SET updated_at=NOW(),account_id=EXCLUDED.account_id '+
    'WHERE native_device_role_locks.role=EXCLUDED.role RETURNING role',
    [deviceHash,role,accountId]);
  return !!rows.length;
}

async function accountRequest(db,request,action,body) {
  const phone=normalizePhone(body.phone);
  if(!['picker','customer','admin'].includes(body.role))return fail('Invalid account type.',400);
  if(action==="register"){
    if(!await withinLimit(db,request,"register",12))return fail("Too many registrations. Please try again in a few minutes.",429);
    const name=trim(body.name,80), email=trim(body.email,254).toLowerCase(), city=trim(body.city,75);
    if(!validEmail(email) || name.length<2 || !validPhone(phone) || !validPassword(body.password) ||
       !["customer","picker"].includes(body.role) || (body.role==="picker" && city.length<2)) {
      return fail("Enter a valid email, Indian mobile number and a password of at least 10 characters. Pickers also need a service city.",422);
    }
    if(body.role==="picker")return fail("Picker registration requires vehicle details and document uploads.",422);
    const status="active";
    const {rows:[user]}=await db.query(
      "INSERT INTO accounts (id,role,status,name,email,phone,city,password_hash) VALUES ($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT DO NOTHING RETURNING id,role,status,name",
      [randomUUID(),body.role,status,name,email,phone,city||null,await hashPassword(body.password)]
    );
    if(!user)return fail("This email or mobile number is already registered for an account. Sign in to continue.",409);
    /* DEVICE_ROLE_REGISTER */
    if(!await claimNativeRole(db,body.deviceId,body.role,user.id)){
      await db.query('DELETE FROM accounts WHERE id=$1',[user.id]);
      return fail('This phone is already assigned to the other MoveRoute app.',409);
    }
    return sendSession(db,request,user);
  }
  if(!await withinLimit(db,request,"login",55))return fail("Too many attempts. Please try again in a few minutes.",429);
  const role=body.role;
  const loginError="Mobile number or password is incorrect for this panel.";
  if(typeof role!=="string" || !Object.hasOwn(rolePaths,role) || !validPhone(phone) || !validPassword(body.password))return fail(loginError,401);
  if(!await withinLimit(db,request,"login-account",12,role+":"+phone))return fail("Too many attempts. Please try again in a few minutes.",429);
  const {rows:[user]}=await db.query("SELECT id,role,status,name,password_hash,suspended_until FROM accounts WHERE role=$1 AND phone=$2",[role,phone]);
  if(!user||!await checkPassword(body.password,user?.password_hash)||user.status==="disabled")return fail(loginError,401);
  if(user.role==="picker"&&new Date(user.suspended_until).getTime()>Date.now())return fail("Captain account is temporarily inactive.",403);
  /* DEVICE_ROLE_LOGIN */
  if(!await claimNativeRole(db,body.deviceId,role,user.id))return fail('This phone is already assigned to the other MoveRoute app.',409);
  return sendSession(db,request,user);
}

async function survey(db,user,body) {
  const pickup=trim(body.pickup,80), destination=trim(body.destination,80), size=trim(body.size,25);
  const moveDate=trim(body.moveDate,10), surveyDate=trim(body.surveyDate,10), surveyType=trim(body.surveyType,20), surveySlot=trim(body.surveySlot,25);
  if(pickup.length<2||destination.length<2||!Object.hasOwn(sizes,size)||!["Video","On-site"].includes(surveyType)||
    !slots.includes(surveySlot)||!dateValid(moveDate)||!dateValid(surveyDate)||surveyDate<today()||moveDate<surveyDate){
    return fail("Check your route, move date and survey slot. Schedule the survey on or before the move date.",422);
  }
  const estimate=body.estimate?.size===size?getEstimate(body.estimate):null;
  const id="MR-"+randomBytes(10).toString("hex").toUpperCase();
  await db.query(
    "WITH created AS (INSERT INTO bookings (id,customer_id,pickup,destination,move_date,home_size,survey_type,survey_date,survey_slot,estimate_low,estimate_high,status) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING id,version,status) INSERT INTO booking_events(id,booking_id,version,status) SELECT $13,id,version,status FROM created",
    [id,user.id,pickup,destination,moveDate,size,surveyType,surveyDate,surveySlot,estimate?.low??null,estimate?.high??null,steps[0],randomUUID()]
  );
  await notify(db,[user.id],'moves',id,'created','Moving enquiry created',pickup+' → '+destination);
  return json({id},201);
}

async function tracking(db,request,user,body) {
  if(!await withinLimit(db,request,"track",40))return fail("Too many checks. Please try again in a few minutes.",429);
  const id=trim(body.id,32).toUpperCase();
  const phone=normalizePhone(body.phone);
  if(!/^MR-[0-9A-F]{20}$/.test(id))return fail("Enter a valid booking ID.",422);
  const {rows:[booking]}=await db.query(
    "SELECT b.id,b.pickup,b.destination,b.move_date,b.survey_date,b.survey_type,b.survey_slot,b.quote,b.status FROM bookings b JOIN accounts a ON a.id=b.customer_id WHERE b.id=$1 AND ((a.phone<>'' AND a.phone=$2) OR b.customer_id=$3)",
    [id,phone,activeRole(user,"customer")?user.id:null]
  );
  if(!booking)return fail("No move matches that booking ID and mobile number.",404);
  const {rows:events}=await db.query("SELECT status,created_at FROM booking_events WHERE booking_id=$1 ORDER BY version",[id]);
  return json({booking,events});
}

async function jobs(db,user) {
  const base="SELECT b.id,b.pickup,b.destination,b.move_date,b.home_size,b.status,b.version,b.updated_at";
  const from=" FROM bookings b JOIN accounts c ON c.id=b.customer_id LEFT JOIN accounts p ON p.id=b.picker_id";
  if(activeRole(user,"admin")){
    const data=await db.query(base+",b.survey_type,b.survey_date,b.survey_slot,b.estimate_low,b.estimate_high,b.quote,b.picker_id AS picker,p.name AS picker_name,c.name AS customer,c.phone"+from+" ORDER BY b.created_at DESC");
    const {rows:pickers}=await db.query("SELECT id,name,email,phone,city,vehicle_type,vehicle_no,CASE WHEN aadhaar_no IS NOT NULL THEN concat('•••• •••• ',right(aadhaar_no,4)) END AS aadhaar_no,CASE WHEN suspended_until>now() THEN 'suspended' ELSE status END AS status, (aadhaar_front IS NOT NULL AND aadhaar_back IS NOT NULL AND vehicle_rc IS NOT NULL AND driving_license IS NOT NULL AND live_photo IS NOT NULL) AS documents_complete,bike_insurance IS NOT NULL AS insured FROM accounts WHERE role='picker' ORDER BY status DESC,name");
    return json({jobs:data.rows,pickers});
  }
  if(activeRole(user,"picker")){
    const {rows:[account]}=await db.query("SELECT vehicle_type FROM accounts WHERE id=$1 AND role='picker'",[user.id]);
    const eligible=canHandleMoves(account?.vehicle_type);
    const {rows}=await db.query(base+",c.name AS customer,c.phone"+from+
      " WHERE b.picker_id=$1 AND ($2::boolean OR b.status<>'Delivered') ORDER BY (b.status='Delivered'),b.move_date",[user.id,eligible]);
    return json({jobs:rows,canMove:eligible||rows.length>0});
  }
  if(activeRole(user,"customer")){
    const {rows}=await db.query(base+",b.quote"+from+" WHERE b.customer_id=$1 ORDER BY b.created_at DESC",[user.id]);
    return json({jobs:rows});
  }
  return authFail();
}

async function approvePicker(db,user,body) {
  if(!activeRole(user,"admin"))return authFail();
  const id=trim(body.id,36);
  if(!uuid(id))return fail("Invalid picker.",422);
  const result=await db.query("UPDATE accounts SET status='active' WHERE id=$1 AND role='picker' AND status='pending' AND vehicle_no IS NOT NULL AND aadhaar_no ~ '^[0-9]{12}$' AND aadhaar_front IS NOT NULL AND aadhaar_back IS NOT NULL AND vehicle_rc IS NOT NULL AND driving_license IS NOT NULL AND live_photo IS NOT NULL AND bike_insurance IS NOT NULL AND vehicle_type IN ('bike','auto') RETURNING id,name,email,vehicle_type",[id]);
  if(!result.rowCount)return fail("Picker is no longer awaiting approval.",409);
  return json({ok:true});
}


const pickerImages={aadhaarFront:"aadhaar_front",aadhaarBack:"aadhaar_back",vehicleRc:"vehicle_rc",drivingLicense:"driving_license",livePhoto:"live_photo",insurance:"bike_insurance"};
const pickerTypes={"image/jpeg":"jpg","image/png":"png","image/webp":"webp"};

async function registerPicker(db,request) {
  if(!await withinLimit(db,request,"register",12))return fail("Too many registrations. Please try again in a few minutes.",429);
  const length=Number(request.headers.get("content-length")||0);
  if(length>5500000)return fail("Images are too large. Each image must be 1 MB or less.",413);
  let data;
  try{data=await request.formData();}catch{return fail("Unable to read registration files.",400);}
  const name=trim(data.get("name"),80), phone=normalizePhone(data.get("phone")),email=trim(data.get("email"),254).toLowerCase();
  const city=trim(data.get("city"),75),password=data.get("password");
  const vehicleType=trim(data.get("vehicleType"),20),vehicleNo=trim(data.get("vehicleNo"),15).toUpperCase(),aadhaarNo=trim(data.get("aadhaarNo"),16);
  if(name.length<2||!validPhone(phone)||!validEmail(email)||!validPassword(password)||city.length<2||
    !['bike','auto'].includes(vehicleType)||!/^[A-Z]{2}[0-9]{2}[A-Z]{2}[0-9]{4}$/.test(vehicleNo)||!/^[0-9]{12}$/.test(aadhaarNo))
    return fail("Check picker name, mobile, email, password, service city, vehicle type, vehicle number and 12-digit Aadhaar number.",422);
  const imageData=[];
  for(const field of Object.keys(pickerImages)){
    const file=data.get(field);
    if(!(file instanceof File)||!pickerTypes[file.type]||file.size<100||file.size>1000000)
      return fail("Upload valid JPG, PNG or WebP images (maximum 1 MB each) for Aadhaar front/back, vehicle RC, driving licence and live photo.",422);
    const bytes=Buffer.from(await file.arrayBuffer());
    const isJpg=bytes[0]===0xff&&bytes[1]===0xd8&&bytes[2]===0xff;
    const isPng=bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]));
    const isWebp=bytes.toString("ascii",0,4)==="RIFF"&&bytes.toString("ascii",8,12)==="WEBP";
    if(!(file.type==="image/jpeg"&&isJpg||file.type==="image/png"&&isPng||file.type==="image/webp"&&isWebp))
      return fail("An uploaded image is not a valid supported image file.",422);
    imageData.push(bytes,file.type);
  }

  const {rows:[user]}=await db.query(
    "INSERT INTO accounts (id,role,status,name,email,phone,city,password_hash,vehicle_type,vehicle_no,aadhaar_no,aadhaar_front,aadhaar_front_type,aadhaar_back,aadhaar_back_type,vehicle_rc,vehicle_rc_type,driving_license,driving_license_type,live_photo,live_photo_type,bike_insurance,bike_insurance_type) VALUES ($1,'picker','pending',$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21) ON CONFLICT DO NOTHING RETURNING id,role,status,name",
    [randomUUID(),name,email,phone,city,await hashPassword(password),vehicleType,vehicleNo,aadhaarNo,...imageData]
  );
  if(!user)return fail("This email or mobile number is already registered for an account.",409);
  /* DEVICE_ROLE_PICKER_REGISTER */
  if(!await claimNativeRole(db,data.get('deviceId'),'picker',user.id)){
    await db.query('DELETE FROM accounts WHERE id=$1',[user.id]);
    return fail('This phone is already assigned to the other MoveRoute app.',409);
  }
  return sendSession(db,request,user);
}
async function pickerDocument(db,request,user){
  const url=new URL(request.url),id=url.searchParams.get("id"),field=url.searchParams.get("kind");
  if(!activeRole(user,"admin")&&!(activeRole(user,"picker")&&id===user.id))return authFail();
  if(!uuid(id)||!Object.hasOwn(pickerImages,field))return fail("Invalid document request.",422);
  const col=pickerImages[field];
  const {rows:[record]}=await db.query(`SELECT ${col} AS bytes, ${col}_type AS mime FROM accounts WHERE id=$1 AND role='picker'`,[id]);
  if(!record?.bytes)return fail("Document unavailable.",404);
  return new Response(record.bytes,{headers:{"Content-Type":record.mime,"Cache-Control":"no-store, private","X-Content-Type-Options":"nosniff","Content-Disposition":"inline"}});
}

async function update(db,user,body) {
  if(!activeRole(user,"admin","picker"))return authFail();
  const id=trim(body.id,32);
  const {rows:[booking]}=await db.query("SELECT id,status,version,picker_id,quote FROM bookings WHERE id=$1",[id]);
  if(!booking || (user.role==="picker" && booking.picker_id!==user.id))return fail("This move is unavailable in your panel.",404);
  if(booking.version!==body.version)return fail("This move changed. Refresh and try again.",409);
  const current=steps.indexOf(booking.status);
  let status=booking.status,picker=booking.picker_id,quote=booking.quote;
  if(body.action==="assign" && user.role==="admin" && current>=3 && current<6){
    const id=trim(body.picker,36);
    if(!uuid(id))return fail("Select an approved picker.",422);
    const {rows:[choice]}=await db.query("SELECT id,vehicle_type FROM accounts WHERE id=$1 AND role='picker' AND status='active' AND (suspended_until IS NULL OR suspended_until<=now())",[id]);
    if(!choice||!canHandleMoves(choice.vehicle_type))return fail("Select an approved Auto or Truck Captain.",422);
    if(picker===choice.id)return json({ok:true});
    picker=choice.id;
  } else if(body.action==="advance" && current>=0 && current<6 && ((user.role==="admin"&&(current<3||picker))||(user.role==="picker"&&current>=3))){
    status=steps[current+1];
    if(status==="Quote shared"){
      if(!Number.isInteger(body.quote)||body.quote<1||body.quote>10000000)return fail("Enter a valid quotation amount.",422);
      quote=body.quote;
    }
  } else return fail("This action is unavailable at the current stage.",409);
  const changed=await db.query(
    "WITH updated AS (UPDATE bookings SET status=$1,picker_id=$2,quote=$3,version=version+1,updated_at=now() WHERE id=$4 AND version=$5 RETURNING id,version,status,picker_id,quote) INSERT INTO booking_events (id,booking_id,version,status) SELECT $6,id,version,status FROM updated RETURNING booking_id",
    [status,picker,quote,id,booking.version,randomUUID()]
  );
  if(changed.rowCount!==1)return fail("This move changed. Refresh and try again.",409);
  const {rows:[detail]}=await db.query("SELECT id,status,pickup,destination,customer_id,picker_id FROM bookings WHERE id=$1",[id]);
  if(detail)await notify(db,[detail.customer_id,detail.picker_id],'moves',id,'status',`Move ${detail.status}`,`${detail.pickup} → ${detail.destination}`);
  return json({ok:true});
}

function isSameOrigin(request) {
  const origin=request.headers.get("origin");
  if(!origin)return false;
  try{
    const parsed=new URL(origin);
    const url=new URL(request.url);
    const host=process.env.VERCEL==="1"
      ? (request.headers.get("x-forwarded-host")||request.headers.get("host"))
      : request.headers.get("host");
    const protocol=process.env.VERCEL==="1"?"https:":url.protocol;
    return parsed.host===(host||url.host) && parsed.protocol===protocol;
  } catch { return false; }
}

export async function handleRequest(request,action,db=getDb()){
  if(['payment-order','captain-pass-balance','captain-cashout','admin-payouts','captain-wallet','parcel-book','bookings'].includes(action))return fail('MoveRoute offers cash bike and auto rides only.',410);

  if(action.startsWith("app-"))return handleAppExperience(request,action,db);
  if(action.startsWith("parcel-"))return handleParcelRequest(request,action,db);
  if(action.startsWith("ride-"))return handleRideRequest(request,action,db);
  const user=await loadUser(db,request);
  if(request.method==="GET"){
    if(action==='bike-monitor'){
      if(!activeRole(user,'admin'))return authFail();
      const {rows:rides}=await db.query(`SELECT r.id,r.vehicle_type,r.status,r.pickup_address,r.drop_address,r.pickup_lat,r.pickup_lng,r.drop_lat,r.drop_lng,
        a.name,a.vehicle_no,a.captain_location_at AS measured,
        CASE WHEN a.captain_location_at>now()-interval '90 seconds' THEN a.captain_lat END AS lat,
        CASE WHEN a.captain_location_at>now()-interval '90 seconds' THEN a.captain_lng END AS lng
        FROM rides r JOIN accounts a ON a.id=r.captain_id WHERE r.vehicle_type IN ('bike','auto') AND r.status IN ('accepted','arrived','in_progress') ORDER BY r.created_at DESC`);
      const {rows:tickets}=await db.query('SELECT s.ride_id,s.category,s.message,s.created_at,a.name FROM ride_support s JOIN accounts a ON a.id=s.sender_id WHERE s.category IS NOT NULL ORDER BY s.created_at DESC LIMIT 50');
      return json({rides,tickets});
    }
    if(action==="account-deletion")return accountDeletion(db,user,request);
    if(action==="captain-cashout")return captainCashout(db,user);
    if(action==="admin-payouts")return adminPayouts(db,user);
    if(action==="captain-wallet")return walletInfo(db,user);
    if(action==="admin-accounts")return adminAccountList(db,user);
    if(action==="captain-profile")return captainProfile(db,user);
    if(action==="live-trip-position")return liveTripPosition(db,user,request);
    if(action==="session"){
      if(user?.role==='picker'&&['active','pending'].includes(user.status)){
        const {rows:[row]}=await db.query("SELECT vehicle_type IN ('bike','auto') AND bike_insurance IS NULL AS missing FROM accounts WHERE id=$1",[user.id]);
        user.needsInsurance=!!row?.missing;
      }
      return json({user});
    }
    if(action==="jobs")return jobs(db,user);
    if(action==="picker-document")return pickerDocument(db,request,user);
    return fail("Page unavailable.",404);
  }
  if(request.method!=="POST")return fail("Method unavailable.",405);
  if(action==='add-insurance'){
    if(!isSameOrigin(request)||user?.role!=='picker'||!['pending','active'].includes(user.status))return authFail();
    if(!await withinLimit(db,request,'insurance',8,user.id))return fail('Try later.',429);
    const file=(await request.formData()).get('insurance');
    if(!(file instanceof File)||file.size<100||file.size>1000000)return fail('Select a JPG or PNG under 1 MB.',422);
    const raw=Buffer.from(await file.arrayBuffer());
    const mime=raw.subarray(0,3).equals(Buffer.from([255,216,255]))?'image/jpeg':raw.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))?'image/png':null;
    if(!mime)return fail('Select a JPG or PNG.',422);
    const saved=await db.query("UPDATE accounts SET bike_insurance=$2,bike_insurance_type=$3,status='pending',captain_online=false WHERE id=$1 AND role='picker' AND vehicle_type IN ('bike','auto') AND bike_insurance IS NULL AND NOT EXISTS(SELECT 1 FROM rides WHERE captain_id=$1 AND status IN ('offered','accepted','arrived','in_progress'))",[user.id,raw,mime]);
    return saved.rowCount?json({ok:true}):fail('Insurance already on file or an active trip must be completed.',409);
  }
  if(action==="picker-register"){
    if(!isSameOrigin(request)||!request.headers.get("content-type")?.startsWith("multipart/form-data"))return fail("Invalid request origin or format.",403);
    return registerPicker(db,request);
  }
  if(!isSameOrigin(request)||
    !request.headers.get("content-type")?.startsWith("application/json"))return fail("Invalid request origin or format.",403);
  const input=await request.text();
  if(input.length>10000)return fail("Request is too large.",413);
  let body;
  try{body=JSON.parse(input);}catch{return fail("Invalid form data.");}
  if(!body||typeof body!=="object"||Array.isArray(body))return fail("Invalid form data.");
  if(action==='bike-finance')return cashReport(db,user,body);

  if(action==="login"||action==="register")return accountRequest(db,request,action,body);
  if(action==="account-deletion")return accountDeletion(db,user,request,body);
  if(action==="logout"){
    if(user?.role==="picker")await db.query(`UPDATE accounts SET captain_online=false,captain_online_at=NULL,captain_location_at=NULL
      WHERE id=$1 AND captain_online=true`,[user.id]);
    return json({ok:true},200,{"Set-Cookie":await endSession(db,request)});
  }
  if(action==="track")return tracking(db,request,user,body);
  if(action==="bookings")return activeRole(user,"customer")?survey(db,user,body):authFail();
  if(['payment-order','payment-verify','payment-status','captain-pass-balance'].includes(action)){
    if(!activeRole(user,'customer','picker'))return authFail();
    if(!await withinLimit(db,request,action,35,user.id))return fail('Too many payment requests. Try again shortly.',429);
    if(action==='payment-order')return createCheckout(db,user,body);
    if(action==='payment-verify')return verifyCheckout(db,user,body);
    if(action==='payment-status')return checkoutStatus(db,user,body);
    return payFromBalance(db,user,body);
  }
  if(action==="captain-cashout"||action==="admin-payouts"){
    if(!activeRole(user,action==="captain-cashout"?"picker":"admin"))return authFail();
    if(!await withinLimit(db,request,action,60,user.id))return fail("Too many payout requests. Try again shortly.",429);
    return action==="captain-cashout"?captainCashout(db,user,body):adminPayouts(db,user,body);
  }
  if(action==="admin-manage")return adminManage(db,user,body);
  if(action==="captain-profile")return captainProfile(db,user,body);
  if(action==="pickers")return approvePicker(db,user,body);
  if(action==="jobs")return update(db,user,body);
  return fail("Page unavailable.",404);
}
