
if(!document.querySelector('link[data-mr-free-tools]')){const l=document.createElement('link');l.rel='stylesheet';l.href='/mr-free-tools.css';l.dataset.mrFreeTools='true';document.head.append(l);}
/* MoveRoute free safety and reporting tools. No third-party SDK or paid API.
 * Shows only on signed-in Customer/Captain pages. Uses existing ride-list endpoint.
 */
const ROLES = {'/customer':'customer','/picker':'picker'};
const ROLE = ROLES[location.pathname];
const active = new Set(['accepted','arrived','in_progress']);
const esc = s => String(s ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const money = n => new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR',maximumFractionDigits:0}).format(Number(n)||0);
const dt = s => s ? new Date(s).toLocaleString('en-IN') : '';
function downloadCSV(records){
  const headers=['Ride','Date','Status','Vehicle','Fare INR','Commission INR','Captain earnings INR'];
  const csv = [headers,...records.map(r=>[r.id,dt(r.created_at),r.status,r.vehicle_type,Number(r.fare)||0,Number(r.commission)||0,(Number(r.fare)||0)-(Number(r.commission)||0)])]
    .map(row=>row.map(v=>'"'+String(v??'').replaceAll('"','""')+'"').join(',')).join('\r\n');
  const blob = new Blob(['\ufeff'+csv],{type:'text/csv;charset=utf-8'});
  const url=URL.createObjectURL(blob); const a=document.createElement('a');
  a.href=url;a.download='moveroute-captain-rides-'+new Date().toISOString().slice(0,10)+'.csv';
  document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),2000);
}
async function json(url){const r=await fetch(url,{credentials:'include',cache:'no-store'});if(!r.ok)throw new Error('Unable to load trip details');return r.json();}
async function mount(){
  if(!ROLE)return;
  try { const session=await json('/api/session');if(session.user?.role!==ROLE)return; }catch{return;}
  const wrapper=document.createElement('section');wrapper.id='mr-free-tools';wrapper.className='mr-free-tools';
  wrapper.innerHTML=`<div class="mr-tool-head"><strong>${ROLE==='picker'?'Trip tools':'Safety'}</strong><button type="button" class="mr-tool-close" aria-label="Hide trip tools">×</button></div><div class="mr-tool-actions"><a href="tel:112" class="mr-tool-emergency" aria-label="Call emergency services 112">SOS · 112</a><button class="mr-tool-share" type="button" disabled>Share trip</button>${ROLE==='picker'?'<button type="button" class="mr-tool-earnings">Earnings</button>':''}</div><div class="mr-tool-info" role="status"></div>`;
  document.body.append(wrapper);
  wrapper.querySelector('.mr-tool-close').addEventListener('click',()=>wrapper.remove());
  const info=wrapper.querySelector('.mr-tool-info');
  const shareButton=wrapper.querySelector('.mr-tool-share');
  let current=null,ridelist=[];
  async function update(){
    if(document.hidden||!wrapper.isConnected)return;
    try {
      const d=await json('/api/ride-list');ridelist=Array.isArray(d.rides)?d.rides:[];
      current=ridelist.find(r=>active.has(r.status))||null;
      shareButton.disabled=!current;
      const finished=ridelist.filter(r=>r.status==='completed');
      if(ROLE==='picker'){
        const today=new Date().toDateString();
        const day=finished.filter(r=>new Date(r.updated_at||r.created_at).toDateString()===today);
        const total=day.reduce((n,r)=>n+(Number(r.fare)||0)-(Number(r.commission)||0),0);
        info.textContent=`Today · ${day.length} rides · ${money(total)} estimated earnings`;
      }else info.textContent=current?'Trip sharing available':'Share trip is available during an active ride';
    }catch{info.textContent='Trip tools unavailable. Check connection.';}
  }
  shareButton.addEventListener('click',async()=>{
    if(!current)return;
    const message=`MoveRoute trip ${current.id}\nStatus: ${current.status}\nPickup: ${current.pickup_address||''}\nDestination: ${current.drop_address||''}\nFor emergencies call 112.\nThis is a trip summary, not a live tracking link.`;
    try{if(navigator.share)await navigator.share({title:'MoveRoute trip',text:message});else {await navigator.clipboard.writeText(message);info.textContent='Trip summary copied';}}
    catch(err){if(err?.name!=='AbortError')info.textContent='Unable to share trip';}
  });
  wrapper.querySelector('.mr-tool-earnings')?.addEventListener('click',()=>{
    downloadCSV(ridelist.filter(r=>r.status==='completed'));
  });
  await update();
  const id=setInterval(()=>{if(!wrapper.isConnected){clearInterval(id);return;}update();},12000);
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',mount,{once:true});else mount();
