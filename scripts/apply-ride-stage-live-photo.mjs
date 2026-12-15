/* Carefully scoped installer: modifies the live repository without replacing updated modules.
   Aborts before changing any source if a required marker is missing. Repeatable. */
import {readFileSync,writeFileSync,existsSync} from 'node:fs';
import {resolve} from 'node:path';
const root=process.cwd();
const names=['public/lib/rides.js','public/mr-ride-finishing.js','app/api/ride-peer-chat/route.js','lib/ride-api.js','lib/parcel-api.js','public/panels/operations.js'];
for(const file of names)if(!existsSync(resolve(root,file)))throw Error('Missing '+file+'. Apply previous Chat/Call and Captain UI updates first. Nothing changed.');
let files=Object.fromEntries(names.map(n=>[n,readFileSync(resolve(root,n),'utf8')]));
const marker='MR_STAGE_LIVE24_V1';
if(files['public/lib/rides.js'].includes(marker)){console.log('Update already installed.');process.exit(0);}
const replace=(file,needle,replacement)=>{
  if(!files[file].includes(needle))throw Error('Unknown version of '+file+'; expected fragment missing: '+needle.slice(0,100)+'. Nothing changed.');
  files[file]=files[file].replace(needle,replacement);
};
// Keep Admin pricing editable while background polling continues.
// Fix legacy 2-km setting: web validation and server accept the same supported minimum.
replace("public/lib/rides.js","min=\"${name==='included_km'?3:0}\"","min=\"${name==='included_km'?1:0}\"");
replace("lib/ride-api.js","[[1,10000],[1,2000],[1,10000],[1,10000],[1,2000],[1,10000],[1,10000],[1,2000],[1,10000],[3,20],[0,20]","[[1,10000],[1,2000],[1,10000],[1,10000],[1,2000],[1,10000],[1,10000],[1,2000],[1,10000],[1,20],[0,20]");
replace("public/lib/rides.js","    if((role==='customer'&&bookingPending)||actionPending||upiDialog?.open)return;","    if((role==='customer'&&bookingPending)||actionPending||upiDialog?.open)return;\n    // Do not reset Admin price inputs while an administrator is editing.\n    if(role==='admin'&&adminTab==='pricing'&&view.querySelector('.ride-settings-form')?.contains(document.activeElement))return;");

// Do not expose OTP after pickup code successfully starts ride.
replace('public/lib/rides.js',
 "role==='customer'&&activeStatuses.has(r.status)?`<div class=\"parcel-codes\"><strong>Ride pickup code: ${clean(r.pickup_code)}</strong></div>`:''",
 "role==='customer'&&['searching','offered','accepted','arrived'].includes(r.status)?`<div class=\"parcel-codes\"><strong>Ride pickup code: ${clean(r.pickup_code)}</strong></div>`:''");
// Map controls are only actionable until trip closure, not after completion.
replace('public/lib/rides.js',
 '<div class="ride-map-actions"><a class="button secondary" href="${routeLink(r.pickup_address,r.drop_address)}"',
 '${[\'completed\',\'cancelled\'].includes(r.status)?\'\':`<div class="ride-map-actions"><a class="button secondary" href="${routeLink(r.pickup_address,r.drop_address)}"');
replace('public/lib/rides.js',
 "${['accepted','arrived'].includes(r.status)?'Navigate to pickup':'Navigate to drop'}</a>`:''}</div>",
 "${['accepted','arrived'].includes(r.status)?'Navigate to pickup':'Navigate to drop'}</a>`:''}</div>`}");
// Only perform a DOM update when server-visible state changes. No 5-second screen blink.
replace('public/lib/rides.js',
 "  let customerDraft=null;",
 "  /* "+marker+" */\n  let lastRideMarkup='';\n  let customerDraft=null;");
replace('public/lib/rides.js',
 "    view.innerHTML=html;",
 "    if(html===lastRideMarkup)return;\n    lastRideMarkup=html;\n    view.innerHTML=html;");
// This also prevents OTP being leaked from the ride-list endpoint once started.
replace('lib/ride-api.js',
 'pickup_code_encrypted:undefined,pickup_code:customer?decrypt(row.pickup_code_encrypted):undefined',
 "pickup_code_encrypted:undefined,pickup_code:customer&&['searching','offered','accepted','arrived'].includes(row.status)?decrypt(row.pickup_code_encrypted):undefined");
// Only contact before pickup verification. Disallow messaging server-side after ride begins.
replace('app/api/ride-peer-chat/route.js',
 "const activeStatuses=new Set(['accepted','arrived','in_progress']);",
 "const activeStatuses=new Set(['accepted','arrived']);");
if(files['app/api/ride-peer-chat/route.js'].includes("connected=activeStatuses.has(r.status)||r.status==='completed'")){
  replace('app/api/ride-peer-chat/route.js',
    "const captain=user.role==='picker',connected=activeStatuses.has(r.status)||r.status==='completed';",
    "const captain=user.role==='picker',connected=activeStatuses.has(r.status);");
}
// Avoid stale peer contact display once trip starts. Mutations work even when card is replaced.
replace('public/mr-ride-finishing.js',
 "const current=/(accepted|arrived|in progress)/.test(status);",
 "const current=/(accepted|arrived)/.test(status);");
replace('public/mr-ride-finishing.js',
 "    if(!preOffer&&!current)return;",
 "    if(!preOffer&&!current){card.querySelector('.mr-peer-panel')?.remove();return;}");
replace('public/mr-ride-finishing.js',
 "    if(!dialog?.open||!currentRide)return;",
 "    if(!dialog?.open||!currentRide)return;\n    const activeCard=[...document.querySelectorAll('.ride-card')].find(c=>rideId(c)===currentRide);\n    if(activeCard&&/(in progress|completed|cancelled)/.test(readStatus(activeCard))){dialog.close();return;}");
// Display no captain self name and vehicle number on his ride card.
replace('public/lib/rides.js',
 "<p>Captain: ${clean(r.captain_name||'Searching nearby Captains')}</p>",
 "${role==='picker'?'':`<p>Captain: ${clean(r.captain_name||'Searching nearby Captains')}</p>`}");
replace('public/lib/rides.js',
 "${r.captain_vehicle_no?`<p>Vehicle number: ${clean(r.captain_vehicle_no)}</p>`:''}",
 "${role!=='picker'&&r.captain_vehicle_no?`<p>Vehicle number: ${clean(r.captain_vehicle_no)}</p>`:''}");
// Guard availability at the server. No dispatch or new acceptance without fresh check.
replace('lib/ride-api.js',
 "AND a.aadhaar_front IS NOT NULL AND a.aadhaar_back IS NOT NULL AND a.vehicle_rc IS NOT NULL AND a.driving_license IS NOT NULL AND a.live_photo IS NOT NULL`",
 "AND a.aadhaar_front IS NOT NULL AND a.aadhaar_back IS NOT NULL AND a.vehicle_rc IS NOT NULL AND a.driving_license IS NOT NULL AND a.live_photo IS NOT NULL\n      AND a.captain_live_check_at > now()-interval '24 hours'`");
replace('lib/ride-api.js',
 'SELECT captain_online AND captain_online_at > now()-interval \'90 seconds\' AS available FROM accounts WHERE id=$1',
 "SELECT captain_online AND captain_online_at > now()-interval '90 seconds' AND captain_live_check_at > now()-interval '24 hours' AS available FROM accounts WHERE id=$1");
// Reject even if the client bypasses its camera prompt; do not affect existing ride completion.
replace('lib/parcel-api.js',
 "    const {rowCount}=await db.query(\"UPDATE accounts SET captain_online=$1,captain_online_at=now() WHERE id=$2 AND role='picker' AND status='active'\",[online,user.id]);",
 "    const {rowCount}=await db.query(\"UPDATE accounts SET captain_online=$1,captain_online_at=now() WHERE id=$2 AND role='picker' AND status='active' AND ($1=false OR captain_live_check_at > now()-interval '24 hours')\",[online,user.id]);\n    if(online&&!rowCount)return bad('Take today’s live photo before going Online.',409);");
replace('lib/parcel-api.js',
 "AND aadhaar_front IS NOT NULL AND aadhaar_back IS NOT NULL AND vehicle_rc IS NOT NULL AND driving_license IS NOT NULL AND live_photo IS NOT NULL\",[assigned]",
 "AND aadhaar_front IS NOT NULL AND aadhaar_back IS NOT NULL AND vehicle_rc IS NOT NULL AND driving_license IS NOT NULL AND live_photo IS NOT NULL AND captain_live_check_at > now()-interval '24 hours'\",[assigned]");
// Captain top slider starts photo only while attempting Online.
replace('public/panels/operations.js',
 '  onlineToggle?.addEventListener(\'click\',async()=>{',
 "  /* "+marker+" */\n  onlineToggle?.addEventListener('click',async()=>{");
replace('public/panels/operations.js',
 "    if(online)window.dispatchEvent(new Event('moveroute:captain-online-tap'));",
 "    if(online){\n      try{const {requireCaptainPhoto}=await import('/lib/captain-live-photo.js');await requireCaptainPhoto();}\n      catch(error){notice.textContent=error.message||'Live photo required.';return;}\n      window.dispatchEvent(new Event('moveroute:captain-online-tap'));\n    }");
// If a Captain leaves the app online for more than 24h, show a reminder once,
// without ever interrupting a current trip or repeating on every 5-second poll.
replace('public/lib/rides.js',
  "  let lastHeartbeat=0;",
  "  let lastPhotoPromptAt=0;\n  const checkPhotoExpiry=async()=>{\n    if(role!=='picker'||document.hidden||!data?.captainOnline||Date.now()-lastPhotoPromptAt<10*60*1000)return;\n    if((data.rides||[]).some(r=>['offered','accepted','arrived','in_progress'].includes(r.status)))return;\n    lastPhotoPromptAt=Date.now();\n    try{const {requireCaptainPhoto}=await import('/lib/captain-live-photo.js');await requireCaptainPhoto();}\n    catch(error){if(notice.isConnected)notice.textContent=error.message||'Daily photo required to receive rides.';}\n  };\n  const photoReminderTimer=role==='picker'?setInterval(()=>{void checkPhotoExpiry();},60000):null;\n  let lastHeartbeat=0;");
replace('public/lib/rides.js',
 "const stop=()=>{if(pollTimer!==null)clearInterval(pollTimer);",
 "const stop=()=>{if(photoReminderTimer!==null)clearInterval(photoReminderTimer);if(pollTimer!==null)clearInterval(pollTimer);");
// Ride screen's backup 'Go Online' button gets the same check.
replace('public/lib/rides.js',
 "    if(b.matches('.ride-go-online')){",
 "    if(b.matches('.ride-go-online')){\n      try{const {requireCaptainPhoto}=await import('/lib/captain-live-photo.js');await requireCaptainPhoto();}\n      catch(error){notice.textContent=error.message||'Live photo required.';return;}");
// Bootstrap stylesheet without changing bundle internals.
replace('public/panels/operations.js',
 'export function renderStaff(role) {',
 "export function renderStaff(role) {\n  if(role!=='admin'&&!document.querySelector('#mr-live-css')){const link=document.createElement('link');link.id='mr-live-css';link.rel='stylesheet';link.href='/captain-live-photo.css';document.head.append(link);}");
// Write only after all checks passed (non-destructive).
for(const [file,code] of Object.entries(files))writeFileSync(resolve(root,file),code);
console.log('Ride stage UI, quiet polling and 24-hour Captain live photo guard applied.');
console.log('NEXT: apply SQL migration, build, then push. Native APK install not required for this foreground web update.');
