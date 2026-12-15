import fs from 'node:fs';
function patch(file, operations) {
  if (!fs.existsSync(file)) throw new Error('Missing source: '+file);
  let value=fs.readFileSync(file,'utf8');let changed=false;
  for(const [needle,replacement,already] of operations){
    if(already && value.includes(already))continue;
    if(!value.includes(needle))throw new Error('Unexpected project version in '+file+'; stop rather than overwrite later fixes. Missing: '+needle.slice(0,95));
    value=value.replace(needle,replacement);changed=true;
  }
  if(changed){fs.writeFileSync(file,value);console.log('Updated',file);}else console.log('Already patched',file);
}
const photo="AND a.captain_live_check_at > now()-interval '24 hours'";
patch('lib/ride-api.js',[
  ["AND a.aadhaar_front IS NOT NULL",photo+"\n      AND a.aadhaar_front IS NOT NULL",photo],
  ["async function listing(db,user){", "// Server-side scheduled dispatch; only exposed via a separately authenticated endpoint.\nexport async function runScheduledDispatch(){\n  const db=getDb();\n  return dispatch(db);\n}\nasync function listing(db,user){","export async function runScheduledDispatch()"],
]);
patch('lib/parcel-api.js',[
  ["AND live_photo IS NOT NULL\",[assigned]", "AND live_photo IS NOT NULL AND captain_live_check_at > now() - interval '24 hours'\",[assigned]", "live_photo IS NOT NULL AND captain_live_check_at > now() - interval '24 hours'"],
  ["const {rowCount}=await db.query(\"UPDATE accounts SET captain_online=$1,captain_online_at=now() WHERE id=$2 AND role='picker' AND status='active'\",[online,user.id]);", "const {rowCount}=await db.query(\"UPDATE accounts SET captain_online=$1,captain_online_at=now() WHERE id=$2 AND role='picker' AND status='active' AND ($1=false OR captain_live_check_at > now()-interval '24 hours')\",[online,user.id]);", "AND ($1=false OR captain_live_check_at > now()-interval '24 hours')"],
  ["return rowCount?reply({ok:true,online}):bad('Captain account unavailable.',403);", "return rowCount?reply({ok:true,online}):bad(online?'24-hour live photo required before going online. Open Captain verification and take a new photo.':'Captain account unavailable.',409);", '24-hour live photo required before going online'],
  ["(a.captain_online AND a.captain_online_at > now() - interval '90 seconds') AS captain_available", "(a.captain_online AND a.captain_online_at > now() - interval '90 seconds' AND a.captain_live_check_at > now() - interval '24 hours') AS captain_available", "AND a.captain_live_check_at > now() - interval '24 hours') AS captain_available"],
]);
// On an unchanged ride list, do not replace forms or rebuild cards; avoid flicker and lost focus.
console.log('Reliability patch applied; repeat-safe.');
