/* Apply to a live MoveRoute checkout. Non-destructive: patches only verified snippets,
   does not replace the existing ride/payment/parcel modules or Android projects. */
import {existsSync,readFileSync,writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
const root=process.cwd();
const path=name=>resolve(root,name);
const required=['public/site.js','public/lib/rides.js','public/mr-pilot-ux.js','lib/ride-api.js',
 'public/mr-ride-finishing.js','public/mr-ride-finishing.css','app/api/ride-peer-chat/route.js','db/ride-peer-chat.sql'];
for(const name of required)if(!existsSync(path(name)))throw Error('Missing '+name+'. Open MoveRoute root, and extract ZIP there first. No source changes made.');
const sources=Object.fromEntries(['public/site.js','public/lib/rides.js','public/mr-pilot-ux.js','lib/ride-api.js'].map(name=>[name,readFileSync(path(name),'utf8')]));
const marker='/* MR_RIDE_MOBILE_FIXES_V2 */';
// Prevent frequent polling from replacing an idle booking form, its text and map.
let rides=sources['public/lib/rides.js'];
const guard="    if(role==='customer'&&count===0&&data.enabled&&view.querySelector('#ride-book-form'))return; // MR_STABLE_CUSTOMER_FORM";
if(!rides.includes('MR_STABLE_CUSTOMER_FORM')){
 if(!rides.includes('    view.innerHTML=html;'))throw Error('Unexpected rides.js markup. No source changes made; supply latest project to reconcile safely.');
 rides=rides.replace('    view.innerHTML=html;',guard+'\n    view.innerHTML=html;');
}
// Cache a route once per unchanged origin/destination, including across re-mounts.
let pilot=sources['public/mr-pilot-ux.js'];
if(!pilot.includes('MR_STABLE_ROUTE_V2')){
 const a=pilot.indexOf('    let seq=0,timer=null,routeKey=\'\',inFlight=false;');
 const b=pilot.indexOf("    form.addEventListener('submit',e=>{",a);
 if(a<0||b<0)throw Error('Unexpected pilot routing script. No source changes made; supply latest project.');
 const code=`    /* MR_STABLE_ROUTE_V2: one routing lookup per unchanged GPS + destination. */
    let seq=0,timer=null,routeKey='',inFlight=false;
    const routeStorageKey='mrRouteEstimateV2';
    const keyFor=()=>[pickup.value.trim().toLowerCase(),drop.value.trim().toLowerCase(),form.elements.namedItem('pickupLat')?.value,form.elements.namedItem('pickupLng')?.value].join('|');
    const readRoute=key=>{
      try{const info=JSON.parse(sessionStorage.getItem(routeStorageKey)||'null');return info?.key===key&&Date.now()-info.savedAt<30*60*1000?info.value:null;}catch{return null;}
    };
    const saveRoute=(key,value)=>{try{sessionStorage.setItem(routeStorageKey,JSON.stringify({key,value,savedAt:Date.now()}));}catch{}};
    const useRoute=async(key,value)=>{
      if(!form.isConnected||key!==keyFor())return;
      distance.value=String(value.distanceKm);routeKey=key;
      display.textContent=value.distanceKm+' km · '+value.etaMinutes+' min';
      form.dispatchEvent(new Event('input',{bubbles:false}));
      if(value.routeCoordinates?.length>1)void drawRoute(value.routeCoordinates);
    };
    const update=async()=>{
      const from=pickup.value.trim(),to=drop.value.trim(),lat=form.elements.namedItem('pickupLat')?.value,lng=form.elements.namedItem('pickupLng')?.value;
      const key=keyFor();
      if(!from||!to||!lat||!lng){distance.value='';routeKey='';display.textContent='Set pickup GPS and destination';mapBox.hidden=true;return;}
      if(key===routeKey&&Number(distance.value)>0)return;
      const cached=readRoute(key);
      if(cached){await useRoute(key,cached);return;}
      const mySeq=++seq;inFlight=true;distance.value='';display.textContent='Calculating route…';
      try{
        const res=await fetch('/api/ride-road-estimate',{method:'POST',headers:{'Content-Type':'application/json'},credentials:'same-origin',body:JSON.stringify({pickupLat:lat,pickupLng:lng,destination:to})});
        const value=await res.json();if(mySeq!==seq||!form.isConnected||key!==keyFor())return;
        if(!res.ok)throw Error(value.error||'Route unavailable');
        if(!Number.isFinite(Number(value.distanceKm))||Number(value.distanceKm)<=0)throw Error('Invalid road distance');
        saveRoute(key,value);await useRoute(key,value);
      }catch(err){if(mySeq===seq&&form.isConnected&&key===keyFor()){distance.value='';display.textContent=err.message||'Route unavailable';mapBox.hidden=true;}}
      finally{if(mySeq===seq)inFlight=false;}
    };
    const schedule=()=>{
      clearTimeout(timer);
      const key=keyFor();if(key===routeKey&&Number(distance.value)>0)return;
      if(key!==routeKey){distance.value='';mapBox.hidden=true;}
      timer=setTimeout(update,350);
    };
    pickup.addEventListener('blur',schedule);drop.addEventListener('blur',schedule);drop.addEventListener('change',schedule);
    form.querySelector('.ride-use-gps')?.addEventListener('click',()=>setTimeout(schedule,1600));
`;
 pilot=pilot.slice(0,a)+code+pilot.slice(b);
}
// Hide passenger phone from Captain before accepting (on the API, not just visually).
let api=sources['lib/ride-api.js'];
if(!api.includes('MR_CONTACT_PRIVACY_V2')){
 const start=api.indexOf('function visibleRide(row,user){');
 const end=api.indexOf('\n}',start);
 if(start<0||end<0)throw Error('Ride API privacy function not found. No source changes made.');
 const original=api.slice(start,end+2);
 if(!original.includes('pickup_code_encrypted')||!original.includes('return {...row'))throw Error('Ride API has different visibility rules. No source changes made.');
 const replacement=`function visibleRide(row,user){
  /* MR_CONTACT_PRIVACY_V2 */
  const customer=user.role==='customer'&&row.customer_id===user.id;
  const connected=['accepted','arrived','in_progress','completed'].includes(row.status);
  return {...row,
    customer_phone:user.role==='picker'&&!connected?null:row.customer_phone,
    captain_phone:user.role==='customer'&&!connected?null:row.captain_phone,
    pickup_code_encrypted:undefined,pickup_code:customer?decrypt(row.pickup_code_encrypted):undefined};
}`;
 api=api.slice(0,start)+replacement+api.slice(end+2);
}
let site=sources['public/site.js'];
if(!site.includes(marker))site+='\n'+marker+"\nif(['/customer','/picker'].includes(location.pathname)){import('/mr-ride-finishing.js').catch(error=>console.warn('Ride UI extension unavailable',error));}\n";
// Write only after all guards passed.
for(const [name,src] of Object.entries({'public/site.js':site,'public/lib/rides.js':rides,'public/mr-pilot-ux.js':pilot,'lib/ride-api.js':api})){
 if(src!==sources[name])writeFileSync(path(name),src);
}
console.log('Ride mobile patch installed: stable route, private contact, Chat/Call, stage controls, Parcel CSS.');
console.log('Next: run the chat SQL migration, npm run build, then Git push. No APK reinstall needed for web updates.');
