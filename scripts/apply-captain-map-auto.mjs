import {readFileSync,writeFileSync,existsSync} from 'node:fs';
import {resolve} from 'node:path';
const root=process.cwd();
const ridePath=resolve(root,'public/lib/rides.js');
const cssPath=resolve(root,'public/site.css');
if(!existsSync(ridePath)||!existsSync(cssPath))throw Error('Run from MoveRoute repository root. Required files missing.');
let ride=readFileSync(ridePath,'utf8'),css=readFileSync(cssPath,'utf8');
const backup=ride;
function addOnce(find,repl,label){if(!ride.includes(find))throw Error(`Unsupported rides.js: ${label}. Nothing has been modified. Send latest ZIP to merge safely.`);ride=ride.replace(find,repl);}
if(!ride.includes('/* MR_CAPTAIN_IDLE_MAP */')){
 addOnce("import {api,escape,rupee} from '/lib/ui.js';", "import {api,escape,rupee} from '/lib/ui.js';\n/* MR_CAPTAIN_IDLE_MAP */\nimport {mountCaptainIdleMap} from '/lib/captain-idle-map.js';", 'import');
 addOnce("  const view=root.querySelector('.ride-content'),notice=root.querySelector('.ride-message');", "  const view=root.querySelector('.ride-content'),notice=root.querySelector('.ride-message');\n  const idleMap=role==='picker'?mountCaptainIdleMap(root):null;\n  const captainPrefs=role==='picker'&&(()=>{try{return JSON.parse(localStorage.getItem('mrCaptainPrefsV1')||'{}')}catch{return {}}})();\n  const rememberCaptainPref=(key,value)=>{if(!captainPrefs)return;captainPrefs[key]=value;try{localStorage.setItem('mrCaptainPrefsV1',JSON.stringify(captainPrefs))}catch{}};\n  let gpsStarting=false;", 'roots');
 addOnce("    const rides=data.rides||[];", "    const rides=data.rides||[];\n    if(role==='picker') {\n      const hasActive=rides.some(r=>['offered','accepted','arrived','in_progress'].includes(r.status));\n      idleMap?.update(!hasActive);\n    }", 'map conditional');
 addOnce("    if(role==='picker'){\n      html+=captainAvailability", "    if(role==='picker'){\n      if(data.captainOnline&&captainPrefs?.gps!==false&&gpsWatch===null){void startGpsSharing(false);}\n      html+=captainAvailability", 'auto gps');
 addOnce("  const stopGps=()=>{if(gpsWatch!==null&&navigator.geolocation)navigator.geolocation.clearWatch(gpsWatch);gpsWatch=null;};", `  function startGpsSharing(manual=true){
    if(gpsWatch!==null||gpsStarting)return Promise.resolve();
    if(!navigator.geolocation){if(manual)notice.textContent='GPS not supported.';return Promise.resolve();}
    gpsStarting=true;
    if(manual)rememberCaptainPref('gps',true);
    let last=0;
    gpsWatch=navigator.geolocation.watchPosition(async pos=>{
      idleMap?.location(pos.coords.latitude,pos.coords.longitude);
      if(Date.now()-last<12000)return;last=Date.now();
      try{await api('/api/parcel-presence',{action:'location',lat:pos.coords.latitude,lng:pos.coords.longitude});}
      catch(err){notice.textContent=err.message;}
    },err=>{
      gpsStarting=false;
      const msg=err?.code===1?'GPS permission denied. Enable location in phone settings.':'GPS temporarily unavailable.';
      notice.textContent=msg;
      stopGps();
      const gpsButton=view.querySelector('.ride-location-start');if(gpsButton)gpsButton.textContent='Share GPS';
      // Do not keep prompting on every polling cycle when permission is denied.
      if(err?.code===1)rememberCaptainPref('gps',false);
    },{enableHighAccuracy:true,timeout:15000,maximumAge:5000});
    gpsStarting=false;
    const gpsButton=view.querySelector('.ride-location-start');if(gpsButton)gpsButton.textContent='Stop GPS';
    return Promise.resolve();
  }
  const stopGps=()=>{if(gpsWatch!==null&&navigator.geolocation)navigator.geolocation.clearWatch(gpsWatch);gpsWatch=null;};`, 'gps function');
 addOnce("upiDialog?.remove();};", "upiDialog?.remove();idleMap?.destroy();};", 'stop map');
 addOnce("    if(b.matches('.ride-sound-enable')){\n      const armed=await buzzer?.arm();", "    if(b.matches('.ride-sound-enable')){\n      rememberCaptainPref('buzzer',true);\n      const armed=await buzzer?.arm();", 'buzzer preference');
 addOnce("      const armPromise=buzzer?.arm();", "      rememberCaptainPref('buzzer',true);\n      rememberCaptainPref('gps',true);\n      const armPromise=buzzer?.arm();", 'online pref');
 const originalGps=`    if(b.matches('.ride-location-start')){
      if(gpsWatch!==null){stopGps();b.textContent='Share my GPS';notice.textContent='GPS sharing stopped.';return;}
      if(!navigator.geolocation){notice.textContent='GPS not supported.';return;}
      b.textContent='Stop GPS';
      let last=0;
      gpsWatch=navigator.geolocation.watchPosition(async pos=>{
        if(Date.now()-last<12000)return;last=Date.now();
        try{await api('/api/parcel-presence',{action:'location',lat:pos.coords.latitude,lng:pos.coords.longitude});notice.textContent='GPS updated '+new Date().toLocaleTimeString('en-IN');}
        catch(err){notice.textContent=err.message;}
      },err=>{notice.textContent=err.message;stopGps();b.textContent='Share my GPS';},{enableHighAccuracy:true,timeout:15000,maximumAge:5000});
    }`;
 addOnce(originalGps,`    if(b.matches('.ride-location-start')){
      if(gpsWatch!==null){stopGps();rememberCaptainPref('gps',false);b.textContent='Share GPS';notice.textContent='GPS paused.';return;}
      rememberCaptainPref('gps',true);await startGpsSharing(true);
    }`,'gps button');
 // A remembered sound choice is best effort. Browser sound unlock still needs real interaction.
 addOnce("  if(role==='picker')window.addEventListener('moveroute:captain-online-tap',()=>buzzer.arm());", "  if(role==='picker')window.addEventListener('moveroute:captain-online-tap',()=>{void buzzer.arm();});",'buzzer gesture');
}
if(!css.includes('/* CAPTAIN_AUTO_MAP_STYLES */'))css+='\n/* CAPTAIN_AUTO_MAP_STYLES */\n'+readFileSync(resolve(root,'public/captain-experience.css'),'utf8');
// Only write after every required replacement succeeded.
if(!ride.includes('mountCaptainIdleMap')||ride===backup)console.log('Ride integrations already applied.');
writeFileSync(ridePath,ride);writeFileSync(cssPath,css);
console.log('Applied Captain foreground idle map, remembered GPS and buzzer preference, auth alignment.');
