import assert from 'node:assert/strict';
import test from 'node:test';
import {readFile} from 'node:fs/promises';

// Browser modules use absolute /lib imports. Load their actual source with
// explicit in-memory test doubles so these tests need no provider keys or network.
const data=source=>'data:text/javascript;base64,'+Buffer.from(source).toString('base64');
let serial=0;
async function load(name,modules){
  const source=await readFile(new URL('../public/lib/'+name,import.meta.url),'utf8');
  const tag=++serial;
  return import(data(source.replace(/(['"])\/lib\/([^'"]+)\1/g,(_match,_quote,file)=>{
    assert.ok(Object.hasOwn(modules,file),'Unexpected dependency: '+file);
    return JSON.stringify(data(modules[file])+'#'+tag);
  }))+'#'+tag);
}
function globals(t,values){
  for(const [key,value] of Object.entries(values)){
    const descriptor=Object.getOwnPropertyDescriptor(globalThis,key);
    Object.defineProperty(globalThis,key,{value,configurable:true,writable:true});
    t.after(()=>descriptor?Object.defineProperty(globalThis,key,descriptor):delete globalThis[key]);
  }
}
const drain=()=>new Promise(resolve=>setImmediate(resolve));

test('Captain Profile hides cashout but preserves dues, wallet history, passes and cash FAQ',async t=>{
  const calls=[];
  const fake={
    api:async path=>{
      calls.push(path);
      if(path==='/api/captain-profile')return {profile:{id:'captain',name:'Captain',profile_language:'en'},stats:{rides:1,parcels:0,rating:5},feedback:{}};
      if(path==='/api/captain-wallet')return {balancePaise:-500,online:true,entries:[{reference:'ride-1',kind:'ride_commission',amount_paise:-500}],duesPolicy:{locked:true}};
      throw Error('Unexpected request: '+path);
    }
  };
  globals(t,{__mrUpdate:fake});
  const {mountCaptainProfile}=await load('captain-operations.js',{
    'captain-dues.js':await readFile(new URL('../public/lib/captain-dues.js',import.meta.url),'utf8'),
    'app-pages.js':'export const appPage=(key,title,body)=>\x60<dialog data-app-page="${key}">${title}${body}</dialog>\x60; export const pageButton=(key,title)=>\x60<button data-app-open="${key}">${title}</button>\x60;',
    'razorpay-checkout.js':'export const openRazorpay=()=>{};',
    'captain-payouts.js':'export const signedMoney=n=>String(n);',
    'ui.js':'export const api=globalThis.__mrUpdate.api; export const escape=v=>String(v??"");'
  });
  const host={addEventListener(){},querySelectorAll(){return [];},innerHTML:'',textContent:''};
  await mountCaptainProfile(host).refresh();
  assert.deepEqual(calls,['/api/captain-profile','/api/captain-wallet']);
  assert.equal(host.textContent,'');
  assert.doesNotMatch(host.innerHTML,/data-app-(?:page|open)="cashout"|Withdraw to bank|Add bank account/);
  for(const expected of ['Pay dues','Ride Pass','Parcel Pass','Ride platform fee','You are offline','Cash or UPI'])assert.ok(host.innerHTML.includes(expected),expected);
});

async function mapScenario(t,{local,initialPoint,leaflet=false}){
  const pickup={lat:26.91,lng:75.81},drop={lat:26.94,lng:75.84};
  const next={lat:26.912,lng:75.812};
  const calls=[],elements=new Map(),windowMock=new EventTarget(),documentMock=new EventTarget();
  let point=initialPoint?pickup:null;
  const node=key=>{if(!elements.has(key))elements.set(key,{});return elements.get(key);};
  const host={isConnected:true,dataset:{liveCaptain:'RD-TEST'},hasAttribute:key=>key==='data-local-captain'&&local,
    querySelector:node,getClientRects:()=>[{}]};
  const root={isConnected:true,querySelectorAll:()=>[host],addEventListener(type,fn){this[type]=fn;},removeEventListener(){}};
  documentMock.hidden=false;
  documentMock.querySelector=()=>leaflet?null:{content:'fake-key'};
  const google={heading(a){calls.push(['angle',a]);},move(){},draw(){},stop(){},recenter(...args){calls.push(['recenter',...args]);},
    fit(...args){calls.push(['fit',...args]);},follow(...args){calls.push(['follow',...args]);},
    route:async()=>[pickup,drop],destroy(){}};
  let zoom=0;
  const layer={addTo(){return this;},setLatLng(){},setLatLngs(){},remove(){},bindTooltip(){return this;}};
  const leafMap={
    setView(p,z){zoom=z;calls.push(['view',p,z]);return this;},
    getZoom(){return zoom;},fitBounds(points){calls.push(['fit',points]);},panTo(p){calls.push(['follow',p]);},
    on(){},attributionControl:{setPrefix(){}},remove(){}
  };
  const L={map:()=>leafMap,tileLayer:()=>layer,polyline:()=>layer,divIcon:()=>({}),marker:()=>layer,circleMarker:()=>layer};
  const fake={googleMap:async(_canvas,_key,center,zoom)=>{calls.push(['initial',center,zoom]);return google;},
    recent:()=>point,leaflet:L};
  let mounted;
  t.after(()=>mounted?.stop());
  globals(t,{__mrUpdate:fake,window:windowMock,document:documentMock,requestAnimationFrame:fn=>{fn(performance.now()+1000);return 1;},cancelAnimationFrame:()=>{},
    fetch:async url=>{
      const trip={pickup,drop,leg:'drop'};
      return Response.json(String(url).includes('road=1')?{trip,road:{target:drop,path:[pickup,drop],planned:!point}}:{point,trip});
    }});
  const {mountLiveCaptainMaps}=await load('live-captain-map.js',{
    'route-progress.js':await readFile(new URL('../public/lib/route-progress.js',import.meta.url),'utf8'),
    'captain-idle-map.js':'export const loadLeaflet=async()=>globalThis.__mrUpdate.leaflet;',
    'captain-location.js':'export const recentCaptainPosition=()=>globalThis.__mrUpdate.recent();',
    'google-trip-map.js':'export const googleMap=globalThis.__mrUpdate.googleMap; export const googleDenied=false; export const recenterButton="";'
  });
  mounted=mountLiveCaptainMaps(root);
  try{
    mounted.refresh();
    await drain();await drain();
    return {calls,pickup,drop,next,update(p){point=p;const e=new Event('moveroute:captain-position');Object.defineProperty(e,'detail',{value:p});windowMock.dispatchEvent(e);},
      click(){root.click({target:{closest:()=>({closest:()=>host})}});},stop:()=>mounted.stop()};
  }catch(error){mounted.stop();throw error;}
}
test('Captain Google navigation follows at street zoom, not trip-wide zoom',async t=>{
  const m=await mapScenario(t,{local:true,initialPoint:true});
  assert.deepEqual(m.calls[0],['initial',m.pickup,19]);
  assert.ok(m.calls.some(c=>c[0]==='recenter'&&c[2]===19));
  assert.ok(!m.calls.some(c=>c[0]==='fit'));
  m.update(m.next);assert.deepEqual(m.calls.at(-1),['follow',m.next]);
  m.click();assert.deepEqual(m.calls.at(-1),['recenter',m.next,19]);
});
test('Customer follows Captain at the same navigation zoom',async t=>{
  const m=await mapScenario(t,{local:false,initialPoint:true});
  assert.deepEqual(m.calls[0],['initial',m.pickup,19]);
  assert.ok(!m.calls.some(c=>c[0]==='fit'));
  m.click();assert.deepEqual(m.calls.at(-1),['recenter',m.pickup,19]);
});
test('Captain switches to street zoom when GPS first becomes available',async t=>{
  const m=await mapScenario(t,{local:true,initialPoint:false});
  assert.ok(m.calls.some(c=>c[0]==='fit'));
  m.update(m.next);
  assert.deepEqual(m.calls.filter(c=>c[0]!=='angle').at(-1),['recenter',m.next,19]);
});
test('Leaflet road fallback starts and recenters Captain at street zoom',async t=>{
  const m=await mapScenario(t,{local:true,initialPoint:true,leaflet:true});
  assert.deepEqual(m.calls[0],['view',m.pickup,19]);
  assert.ok(!m.calls.some(c=>c[0]==='fit'));
  m.update(m.next);assert.deepEqual(m.calls.at(-1),['follow',m.next]);
  m.click();assert.deepEqual(m.calls.at(-1),['view',m.next,19]);
});

test('Navigation uses the road before movement, ignores drift, then turns right and left',async t=>{
  const m=await mapScenario(t,{local:true,initialPoint:true});
  const angles=()=>m.calls.filter(c=>c[0]==='angle').map(c=>c[1]);
  assert.ok(angles()[0]>35&&angles()[0]<50);
  m.update({...m.pickup,lat:m.pickup.lat+.00001});
  assert.equal(angles().length,1);
  const east={...m.pickup,lng:m.pickup.lng+.0002};
  m.update(east);
  assert.ok(Math.abs(angles().at(-1)-90)<.01);
  m.update({...east,lat:east.lat+.0002});
  assert.ok(Math.abs(angles().at(-1))<.01);
});
test('Customer faces the same forward road at startup',async t=>{
  const m=await mapScenario(t,{local:false,initialPoint:true});
  const a=m.calls.find(c=>c[0]==='angle')?.[1];
  assert.ok(a>35&&a<50);
});
