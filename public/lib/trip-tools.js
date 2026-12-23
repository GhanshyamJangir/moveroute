import {mountJaipurBookingMap} from '/lib/jaipur-booking-map.js';
import {loadLeaflet} from '/lib/captain-idle-map.js';
import {inJaipur} from '/lib/jaipur-zone.js';
import {escape as esc,api} from '/lib/ui.js';

async function pulse(params){
  const res=await fetch('/api/trip-pulse?'+new URLSearchParams(params),{cache:'no-store',signal:AbortSignal.timeout(9000)});
  if(!res.ok)throw Error('Update unavailable');
  return res.json();
}
export function bookingTools(form){
  const host=form.querySelector('[data-city-map]');
  const draw=mountJaipurBookingMap(host,form);
  const f=form.elements;
  form.addEventListener('moveroute:map-place',({detail:{name,place}})=>{
    const input=f[name];
    input.value=place.label;
    if(name==='pickup'){f.pickupLat.value=place.lat;f.pickupLng.value=place.lng;f.pickupLandmark.value='';}
    else {input.dataset.placeLat=place.lat;input.dataset.placeLng=place.lng;}
    input.dispatchEvent(new Event('change',{bubbles:true}));
  });
  let last='',version=0;
  function sync(){
    draw();
    const lat=f.pickupLat.value,lng=f.pickupLng.value,key=lat+','+lng;
    if(last===key)return;
    last=key;
    const current=++version;
    const fields=form.querySelectorAll('[data-pickup-estimate]');
    fields.forEach(e=>e.textContent='Checking…');
    if(!inJaipur(lat,lng))return;
    pulse({mode:'nearby',lat,lng}).then(({vehicles})=>{
      if(current!==version)return;
      fields.forEach(e=>{
        const item=vehicles.find(x=>x.kind===e.dataset.pickupEstimate);
        e.textContent=item?'~'+item.minutes+' min pickup':'None nearby';
      });
    }).catch(()=>{if(current===version){last='';fields.forEach(e=>e.textContent='ETA unavailable');}});
  }
  form.addEventListener('change',e=>{if(['pickup','drop'].includes(e.target.name))sync();});
  form.querySelector('.ride-vehicle-back').addEventListener('click',()=>requestAnimationFrame(sync));
  sync();
}
const searchCounts=new WeakMap();
export function searchingTools(view,ride){
  const el=view.querySelector('[data-nearby-count]');
  if(!el||!ride)return;
  const key=[ride.id,ride.pickup_lat,ride.pickup_lng,ride.vehicle_type].join(':');
  const previous=searchCounts.get(el);
  if(previous?.key===key&&(previous.pending||Date.now()-previous.time<12000))return;
  const record={key,pending:true,time:Date.now()};
  searchCounts.set(el,record);
  pulse({mode:'nearby',lat:ride.pickup_lat,lng:ride.pickup_lng}).then(({vehicles})=>{
    if(searchCounts.get(el)!==record||!el.isConnected)return;
    const n=vehicles.find(v=>v.kind===ride.vehicle_type)?.count||0;
    el.textContent=n+' available within 5 km';
    if(n){
      const row=document.createElement('span');row.className='mr-nearby';row.setAttribute('aria-hidden','true');
      for(let i=0;i<Math.min(n,5);i++){
        const vehicle=document.createElement('span');
        vehicle.textContent=ride.vehicle_type==='bike'?'🏍️':ride.vehicle_type==='auto'?'🛺':'🚕';
        row.append(vehicle);
      }
      el.prepend(row);
    }
  }).catch(()=>{if(searchCounts.get(el)===record&&el.isConnected)el.textContent='Checking availability…';}).finally(()=>{record.pending=false;});
}
export function enhanceActions(view){
  const labels={accept:'Accept ride',arrive:'Arrive',start:'Start ride',finish:'Complete ride'};
  for(const form of view.querySelectorAll('form.ride-action')){
    const label=labels[form.dataset.action];
    const btn=form.querySelector('button.primary');
    if(!btn||!label||btn.classList.contains('mr-slide'))continue;
    btn.classList.add('mr-slide');
    btn.textContent='Swipe to '+label.toLowerCase();
    btn.setAttribute('aria-label',label);
    let origin=null,travel=0,max=0;
    function reset(){origin=null;travel=0;btn.style.setProperty('--travel','0px');}
    btn.addEventListener('pointerdown',e=>{
      if(!e.isPrimary||e.button!==0)return;
      origin=e.clientX;max=Math.max(1,btn.clientWidth-56);btn.setPointerCapture(e.pointerId);
    });
    btn.addEventListener('pointermove',e=>{
      if(origin===null||!e.isPrimary)return;
      travel=Math.min(max,Math.max(0,e.clientX-origin));btn.style.setProperty('--travel',travel+'px');
    });
    btn.addEventListener('pointercancel',reset);
    btn.addEventListener('lostpointercapture',reset);
    btn.addEventListener('pointerup',e=>{
      if(origin===null||!e.isPrimary)return;
      const done=travel>=max*.77;
      reset();
      if(done&&!btn.disabled&&form.isConnected)form.requestSubmit(btn);
    });
    btn.addEventListener('click',e=>{if(e.detail>0){e.preventDefault();e.stopImmediatePropagation();}});
  }
}
export function trustedContact(root,userId){
  const key='mr-trusted:'+userId;
  root.addEventListener('click',async e=>{
    const b=e.target.closest('[data-trusted]');
    if(!b)return;
    try{
      let number=prompt('Trusted mobile number · 10 digits. Leave blank to remove from this device.',localStorage.getItem(key)||'');
      if(number===null)return;
      number=number.trim();
      if(!number){localStorage.removeItem(key);return;}
      if(!/^[6-9][0-9]{9}$/.test(number)){alert('Enter a valid 10-digit number.');return;}
      localStorage.setItem(key,number);
      if(!confirm('Open SMS to share your live trip with '+number+'?'))return;
      b.disabled=true;
      const {url}=await api('/api/ride-safety',{action:'share',rideId:b.dataset.trusted});
      location.href='sms:+91'+number+'?body='+encodeURIComponent('Track my MoveRoute ride: '+url);
    }catch{alert('Unable to share. Try Share live trip.');}finally{b.disabled=false;}
  });
}
const fmt=n=>Number(n).toLocaleString('en-IN',{maximumFractionDigits:2});
const rate=(x,n)=>Number(n)?Math.round(100*x/n)+'%':'—';
function table(labels,rows){
  return '<div class="mr-report"><table><thead><tr>'+labels.map(v=>'<th>'+esc(v)+'</th>').join('')+'</tr></thead><tbody>'+rows.map(r=>'<tr>'+r.map(v=>'<td>'+esc(String(v??'—'))+'</td>').join('')+'</tr>').join('')+'</tbody></table>'+(rows.length?'':'<p>No records in this period.</p>')+'</div>';
}
export function adminTools(root){
  const panel=document.createElement('section');
  panel.className='mr-ops';
  panel.innerHTML='<header><h2>Jaipur · Live rides</h2><button type="button" class="button secondary">Refresh</button></header><p role="status"></p><div class="mr-fleet"></div><small>Green · available &nbsp; Blue · on ride &nbsp; Amber/red · pickups in the last 2 hours</small><div data-active></div><details><summary>Reports · last 30 days</summary><div data-report></div></details>';
  root.querySelector('.ride-content').before(panel);
  const canvas=panel.querySelector('.mr-fleet'),status=panel.querySelector('p');
  let layer,map,L,working=false;
  function renderMap(d){
    map.invalidateSize();layer.clearLayers();
    for(const h of d.heat){
      if(!inJaipur(h.lat,h.lng))continue;
      const n=Number(h.n);
      const radius=550+Math.min(800,n*60);
      for(const factor of [1,.78,.56,.36]){
        const circle=L.circle([+h.lat,+h.lng],{radius:radius*factor,stroke:false,fillOpacity:Math.min(.34,.06+n*.025),fillColor:n>5&&factor<.8?'#dd3519':'#ffa113'}).addTo(layer);
        circle.bindTooltip(n+' pickups');
      }
    }
    for(const c of d.fleet){
      if(!inJaipur(c.lat,c.lng))continue;
      const text=document.createElement('span');text.textContent=[c.name,c.vehicle_no,c.trip].filter(Boolean).join(' · ');
      L.circleMarker([+c.lat,+c.lng],{radius:7,color:'white',weight:2,fillOpacity:1,fillColor:c.trip?'#186ad6':'#087756'}).addTo(layer).bindTooltip(text);
    }
  }
  async function refresh(){
    if(!root.isConnected){clearInterval(timer);map?.remove();return;}
    if(document.hidden||root.hidden||working||!root.getClientRects().length)return;
    working=true;
    try{
      const d=await pulse({mode:'board'});
      const waiting=d.active.filter(t=>['searching','offered'].includes(t.status));
      const stale=d.fleet.filter(c=>!inJaipur(c.lat,c.lng)).length;
      status.classList.toggle('mr-warn',waiting.length>0);
      status.textContent=d.fleet.length+' online · '+stale+' without Jaipur GPS · '+waiting.length+' unassigned · '+new Date().toLocaleTimeString();
      panel.querySelector('[data-active]').innerHTML=table(['Ride','Status','Vehicle','Pickup','Drop','Elapsed'],d.active.map(t=>[t.id,t.status,t.vehicle_type,t.pickup_address,t.drop_address,Math.floor(t.seconds/60)+'m '+t.seconds%60+'s']));
      if(!map){
        L=await loadLeaflet();map=L.map(canvas,{scrollWheelZoom:false}).setView([26.9124,75.7873],11);
        L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{attribution:'© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>'}).addTo(map);
        layer=L.layerGroup().addTo(map);
      }
      renderMap(d);
    }catch{status.textContent='Live update unavailable · retrying';}finally{working=false;}
  }
  const details=panel.querySelector('details'),report=panel.querySelector('[data-report]');
  async function reports(){
    if(!details.open)return;
    report.textContent='Loading…';
    try{
      const d=await pulse({mode:'report'});
      report.innerHTML='<h3>Daily cash rides · IST</h3>'+table(['Date','Cash ₹','Commission ₹','Avg match (min)','Avg arrival (min)'],d.days.map(x=>[x.day,fmt(x.cash),fmt(x.commission),x.match_min,x.wait_min]))+
      '<h3>Captain performance</h3>'+table(['Captain','Vehicle','Offers','Accepted','Cancelled after accept','Completed','Lifetime stars'],d.performance.map(x=>[x.name,x.vehicle_no,x.offers,rate(x.accepted,x.offers),rate(x.cancelled,x.accepted),x.completed,x.rating]));
    }catch{report.textContent='Report unavailable. Retry with Refresh.';}
  }
  details.addEventListener('toggle',reports);
  panel.querySelector('button').onclick=()=>{refresh();reports();};
  const timer=setInterval(refresh,12000);void refresh();
}
