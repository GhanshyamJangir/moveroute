import {api,escape as esc} from '/lib/ui.js';
import {googleMap} from '/lib/google-trip-map.js';
export function monitor(root){
 const el=document.createElement('section');
 el.className='mr-report';
 el.innerHTML='<h2>Live rides · Jaipur</h2><select aria-label="Active ride"></select><div data-location role="status"></div><div data-map style="height:420px;border-radius:18px;overflow:hidden" hidden></div><h3>Recent support requests</h3><div data-tickets></div>';
 root.replaceChildren(el);
 const select=el.querySelector('select'),box=el.querySelector('[data-location]'),canvas=el.querySelector('[data-map]');
 let map,stopped=false,timer,last='',rides=[];
 function stop(){stopped=true;clearTimeout(timer);map?.destroy();observer.disconnect()}
 const observer=new MutationObserver(()=>{if(root.hidden||!el.isConnected)stop()});
 observer.observe(root,{attributes:true,childList:true});
 async function paint(){
  const ride=rides.find(r=>r.id===select.value);
  if(!ride){box.textContent='No active rides';canvas.hidden=true;return}
  const key=document.querySelector('meta[name="moveroute-maps-js-key"]')?.content;
  const fresh=ride.lat!=null&&ride.lng!=null&&Date.now()-Date.parse(ride.measured)<90000;
  box.textContent=[ride.name,ride.vehicle_type,ride.vehicle_no,ride.status,ride.pickup_address+' → '+ride.drop_address,fresh?'GPS active':'Waiting for current GPS'].join(' · ');
  if(!key){box.textContent+=' · Google Maps key required';return}
  canvas.hidden=false;
  const pickup={lat:ride.pickup_lat,lng:ride.pickup_lng},drop=ride.drop_lat==null?null:{lat:ride.drop_lat,lng:ride.drop_lng};
  try{
   if(!map)map=await googleMap(canvas,key,pickup,14);
   if(stopped){map.destroy();return}
   const pin=fresh?{lat:ride.lat,lng:ride.lng}:null;
   map.move('pickup',pickup);map.move('drop',drop);map.move('captain',pin);
   if(last!==ride.id)map.fit([pickup,drop,pin].filter(Boolean));else if(pin)map.follow(pin);
   last=ride.id;
  }catch{canvas.hidden=true;box.textContent+=' · Map unavailable'}
 }
 select.onchange=()=>void paint();
 async function refresh(){
  if(stopped)return;
  if(!document.hidden)try{
   const d=await api('/api/bike-monitor');
   if(stopped)return;
   rides=d.rides;
   const old=select.value;
   select.replaceChildren(...rides.map(r=>new Option(r.id+' · '+r.name,r.id)));
   if(rides.some(r=>r.id===old))select.value=old;
   select.hidden=!rides.length;
   const tickets=el.querySelector('[data-tickets]');
   if(!tickets.contains(document.activeElement))tickets.innerHTML=d.tickets.map(t=>`<section><strong>${esc(t.category)} · ${esc(t.ride_id)}</strong><p>${esc(t.message)}</p><small>${esc(t.name)} · ${esc(new Date(t.created_at).toLocaleString('en-IN'))}</small></section>`).join('')||'No requests';
   await paint();
  }catch(e){box.textContent=e.message;canvas.hidden=true}
  if(!stopped)timer=setTimeout(refresh,10000);
 }
 refresh();
}
