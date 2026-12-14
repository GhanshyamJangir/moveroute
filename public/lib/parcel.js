import {api,escape,rupee,handleSubmit} from '/lib/ui.js';
const statuses={requested:'Awaiting assignment',assigned:'Captain assigned',accepted:'Captain accepted',picked_up:'Picked up',in_transit:'On the way',delivered:'Delivered',cancelled:'Cancelled',disputed:'Disputed'};
const vehicleLabels={bike:'Bike',auto:'Auto',tuktuk:'Tuk Tuk / Loader',mini_truck:'Mini truck',big_truck:'Big truck'};
const clean=v=>escape(v??'');
const geoLink=(lat,lng)=>`https://www.openstreetmap.org/?mlat=${encodeURIComponent(lat)}&mlon=${encodeURIComponent(lng)}#map=16/${encodeURIComponent(lat)}/${encodeURIComponent(lng)}`;
let activeGps=null;
let gpsParcelId=null;
function stopGps(){if(activeGps!==null&&navigator.geolocation){navigator.geolocation.clearWatch(activeGps);}activeGps=null;gpsParcelId=null;}
window.addEventListener('pagehide',stopGps);
const policy='Parcels must weigh 10 kg or less, be safe and legal, and fit securely inside the selected vehicle. Do not send cash, jewellery, precious metals, weapons, explosives, drugs, alcohol, hazardous/flammable items, medicines, animals, or other illegal or high-value prohibited items. Sender is responsible for accurate item disclosure and secure packing.';
function vehicleOptions(selected='bike'){
  return Object.entries(vehicleLabels).map(([value,label])=>`<option value="${value}" ${value===selected?'selected':''}>${label}</option>`).join('');
}
function renderNotes(data){
  const unread=data.notifications.filter(n=>!n.is_read).length;
  return `<details class="parcel-notifications"><summary>Notifications ${unread?'('+unread+' new)':''}</summary><div class="parcel-note-list">${data.notifications.map(n=>`<p class="${n.is_read?'':'unread'}"><small>${new Date(n.created_at).toLocaleString('en-IN')}</small> ${clean(n.message)}</p>`).join('')||'No notifications.'}</div><button class="button secondary" data-parcel-read type="button">Mark notifications read</button></details>`;
}
function renderBookingForm(s){
  return `<section class="card parcel-create"><h2>Send a small parcel</h2><p class="muted">Admin can fully control parcel pricing from the Main panel. Customer selects the required vehicle type and gets a live estimated fare.</p>
    <form id="parcel-booking-form" class="parcel-form">
      <label>Pickup address<input name="pickup" required minlength="5" maxlength="240" placeholder="Full pickup address"></label>
      <label>Drop address<input name="drop" required minlength="5" maxlength="240" placeholder="Full delivery address"></label>
      <label>Vehicle type<select name="vehicleType" required>${vehicleOptions('bike')}</select></label>
      <label>Estimated road distance (km)<input name="distance" type="number" required min="0.1" max="100" step="0.1" placeholder="e.g. 5"></label>
      <label>Parcel contents<input name="description" required minlength="3" maxlength="160" placeholder="e.g. clothes, documents"></label>
      <label>Weight (kg, maximum 10)<input name="weight" type="number" required min="0.1" max="10" step="0.1"></label>
      <label>Receiver name<input name="receiverName" required minlength="2" maxlength="90"></label>
      <label>Receiver mobile number<input name="receiverPhone" required inputmode="numeric" pattern="[6-9][0-9]{9}" maxlength="10"></label>
      <label class="check"><input name="priority" type="checkbox"> Priority delivery (+${rupee(s.priority_surcharge)})</label>
      <div class="parcel-quote" id="parcel-quote">Enter distance, weight and vehicle type to see the estimated fare.</div>
      <small>Current formula: base fare + extra km + heavy parcel surcharge + selected vehicle surcharge + optional priority.</small>
      <details><summary>Parcel safety policy</summary><p>${policy}</p></details>
      <label class="check"><input type="checkbox" name="policyAccepted" required> I have read and accept the parcel safety policy.</label>
      <p class="form-error" role="alert"></p><button class="button primary" type="submit">Book parcel</button>
    </form><p class="parcel-code-result" role="status" id="parcel-created"></p></section>`;
}
function fare(s,d,w,priority,vehicleType){
  const addon={bike:s.bike_surcharge||0,auto:s.auto_surcharge||0,tuktuk:s.tuktuk_surcharge||0,mini_truck:s.mini_truck_surcharge||0,big_truck:s.big_truck_surcharge||0}[vehicleType]||0;
  return s.base_fare+Math.max(0,Math.ceil(d-s.included_km))*s.per_km+(w>5?s.medium_surcharge:0)+(priority?s.priority_surcharge:0)+addon;
}
function route(p){return `<strong>${clean(p.pickup_address)} → ${clean(p.drop_address)}</strong>`;}
function codes(p){return `<div class="parcel-codes"><p>Pickup code: <strong>${clean(p.pickup_code)}</strong></p><p>Delivery code: <strong>${clean(p.delivery_code)}</strong></p><small>Only give the pickup code when the captain collects your parcel, and the delivery code after the receiver confirms delivery. Do not share both codes together.</small></div>`;}
function captainOptions(p,data){
  return (data.captains||[])
    .filter(c=>c.status==='active'&&c.documents_complete&&(!p.vehicle_type||c.vehicle_type===p.vehicle_type))
    .map(c=>`<option value="${clean(c.id)}" ${c.id===p.captain_id?'selected':''}>${clean(c.name)} - ${clean(c.city)} - ${clean(vehicleLabels[c.vehicle_type]||c.vehicle_type||'Vehicle pending')}</option>`).join('');
}
function actions(p,role,data){
  const id=clean(p.id);
  let html='';
  if(role==='admin'&&['requested','assigned','accepted'].includes(p.status))html+=`<form class="parcel-action-form" data-id="${id}" data-action="assign"><label>Assign approved captain (${clean(vehicleLabels[p.vehicle_type]||p.vehicle_type)})<select name="captainId" required><option value="">Choose captain</option>${captainOptions(p,data)}</select></label><button class="button secondary">Assign / Reassign</button></form>`;
  if(role==='picker'&&p.status==='assigned')html+=`<form class="parcel-action-form" data-id="${id}" data-action="accept"><button class="button primary">Accept delivery</button></form>`;
  if(role==='picker'&&p.status==='accepted')html+=`<form class="parcel-action-form" data-id="${id}" data-action="pickup"><label>Enter pickup code<input name="code" type="text" inputmode="numeric" pattern="[0-9]{6}" maxlength="6" autocomplete="off" required></label><button class="button primary">Confirm pickup</button></form>`;
  if(role==='picker'&&p.status==='picked_up')html+=`<form class="parcel-action-form" data-id="${id}" data-action="in_transit"><button class="button secondary">Start delivery</button></form>`;
  if(role==='picker'&&['picked_up','in_transit'].includes(p.status))html+=`<form class="parcel-action-form" data-id="${id}" data-action="deliver"><label>Enter delivery code<input name="code" type="text" inputmode="numeric" maxlength="6" pattern="[0-9]{6}" autocomplete="off" required></label><button class="button primary">Confirm delivery</button></form>`;
  if(role==='picker'&&['assigned','accepted','picked_up','in_transit'].includes(p.status))html+=`<button type="button" class="button secondary parcel-gps" data-id="${id}">Start live GPS (while app open)</button>`;
  if(['requested','assigned','accepted'].includes(p.status)&&role!=='picker')html+=`<form class="parcel-action-form" data-id="${id}" data-action="cancel"><label>Cancel reason<input name="reason" maxlength="300" required minlength="3"></label><button class="button secondary">Cancel parcel</button></form>`;
  if(role==='customer'&&p.status==='delivered')html+=`<form class="parcel-action-form" data-id="${id}" data-action="rate"><label>Rate captain<select name="rating"><option value="5">★★★★★ (5)</option><option value="4">★★★★ (4)</option><option value="3">★★★ (3)</option><option value="2">★★ (2)</option><option value="1">★ (1)</option></select></label><label>Comment<input name="comment" maxlength="400"></label><button class="button secondary">Save rating</button></form>`;
  if(role==='customer'||role==='picker'||role==='admin')html+=`<form class="parcel-action-form" data-id="${id}" data-action="dispute"><label>Report a problem<input name="reason" minlength="8" maxlength="800" required></label><button class="button secondary">Open dispute</button></form>`;
  return html;
}
function parcelCard(p,role,data){
  const gps=p.captain_lat!=null&&p.captain_lng!=null;
  return `<article class="card parcel-card"><div class="section-title"><h3>${clean(p.id)}</h3><span class="badge">${clean(statuses[p.status]||p.status)}</span></div>
    <p>${route(p)}</p><div class="parcel-meta"><span>Parcel: ${clean(p.weight_kg)} kg</span><span>${rupee(p.fare)}</span><span>${clean(p.description)}</span></div>
    <p>Vehicle: ${clean(vehicleLabels[p.vehicle_type]||p.vehicle_type||'Bike')}</p>
    ${role==='admin'?`<p>Customer: ${clean(p.customer_name)} · ${clean(p.customer_phone)}</p>`:''}
    <p>Captain: ${clean(p.captain_name||'Awaiting Admin assignment')}</p>
    ${gps?`<p><a href="${geoLink(p.captain_lat,p.captain_lng)}" target="_blank" rel="noopener">View latest captain location on map</a> <small>Updated ${new Date(p.location_updated_at).toLocaleTimeString('en-IN')}</small></p>`:''}
    ${role==='customer'?codes(p):''}
    ${actions(p,role,data)}
    <details class="parcel-details" data-id="${clean(p.id)}"><summary>Timeline & in-app support</summary><div class="parcel-extra">Open to view timeline and messages.</div><form class="parcel-action-form" data-id="${clean(p.id)}" data-action="message"><label>Message (visible to Admin, customer and assigned captain)<input maxlength="1000" name="message" required></label><button class="button secondary">Send message</button></form></details>
  </article>`;
}
function adminView(data){
  const s=data.settings;
  const live=data.parcels.filter(p=>p.captain_lat!=null&&p.captain_lng!=null&&['assigned','accepted','picked_up','in_transit'].includes(p.status));
  const revenue=data.parcels.filter(p=>p.status==='delivered').reduce((total,p)=>total+p.fare,0);
  const commission=data.parcels.filter(p=>p.status==='delivered').reduce((total,p)=>total+p.commission,0);
  const openDisputes=data.disputes?.filter(d=>d.status==='open').length||0;
  return `<div class="parcel-admin-meta"><div class="card"><strong>${data.parcels.length}</strong><small>All parcel bookings</small></div><div class="card"><strong>${rupee(revenue)}</strong><small>Delivered order value</small></div><div class="card"><strong>${rupee(commission)}</strong><small>Platform commission (recorded, not settled)</small></div></div>
    <details class="card" open><summary>Pricing control</summary><form class="parcel-settings-form parcel-form">${[
      ['base_fare','Base fare'],['included_km','Included kilometres'],['per_km','Per additional km'],['medium_surcharge','Above 5 kg surcharge'],['priority_surcharge','Priority surcharge'],['bike_surcharge','Bike surcharge'],['auto_surcharge','Auto surcharge'],['tuktuk_surcharge','Tuk Tuk surcharge'],['mini_truck_surcharge','Mini truck surcharge'],['big_truck_surcharge','Big truck surcharge'],['commission_pct','Commission percentage']
    ].map(([name,label])=>`<label>${label}<input type="number" min="0" max="10000" step="1" name="${name}" required value="${s[name]}"></label>`).join('')}<div class="parcel-quote"><strong>Fare formula</strong><br>Base fare + extra km + optional heavy surcharge + selected vehicle surcharge + optional priority.</div><button class="button primary">Save pricing</button></form></details>
    <details class="card"><summary>Active captain GPS map (${live.length})</summary>${live.length?live.map(p=>`<p>${clean(p.captain_name)} · ${clean(vehicleLabels[p.vehicle_type]||p.vehicle_type)} · ${clean(p.id)} · <a href="${geoLink(p.captain_lat,p.captain_lng)}" target="_blank" rel="noopener">View map pin</a> (${new Date(p.location_updated_at).toLocaleString('en-IN')})</p>`).join(''):'No active shared GPS locations yet.'}<small>GPS updates when captain has granted permission and the page is open; not background native tracking.</small></details>
    <details class="card"><summary>Disputes (${openDisputes} open)</summary>${(data.disputes||[]).map(d=>`<div class="parcel-dispute"><p>${clean(d.parcel_id)} · ${clean(d.opened_name)}: ${clean(d.reason)} (${clean(d.status)})</p>${d.status==='open'?`<form class="parcel-action-form" data-id="${clean(d.parcel_id)}" data-action="resolve"><input name="disputeId" type="hidden" value="${clean(d.id)}"><label>Resolution<input name="resolution" required minlength="3" maxlength="800"></label><button class="button secondary">Resolve dispute</button></form>`:`<p>Resolution: ${clean(d.resolution)}</p>`}</div>`).join('')||'No disputes.'}</details>`;
}
function mainPanel(role,root){
  let data=null;
  const notice=document.createElement('p');notice.className='form-error';notice.setAttribute('role','alert');
  root.innerHTML='<div class="parcel-panel" ><h2>Small parcel delivery</h2><div class="parcel-controls"><button class="button secondary parcel-refresh" type="button">Refresh</button></div></div>';
  const panel=root.firstElementChild;panel.append(notice);
  const contents=document.createElement('div');panel.append(contents);
  async function refresh(){
    data=await api('/api/parcel-list');
    contents.innerHTML=renderNotes(data)+(role==='customer'?renderBookingForm(data.settings):'')+(role==='admin'?adminView(data):'')+`<h2>Parcel ${role==='admin'?'orders':'history'} (${data.parcels.length})</h2><div class="parcel-list">${data.parcels.map(p=>parcelCard(p,role,data)).join('')||'<p class="empty">No parcel bookings yet.</p>'}</div>`;
    const book=contents.querySelector('#parcel-booking-form');
    if(book){
      const quote=()=>{
        const d=Number(book.elements.distance.value),w=Number(book.elements.weight.value),vehicleType=book.elements.vehicleType.value;
        book.querySelector('#parcel-quote').textContent=d>0&&w>0&&w<=10?'Estimated fare: '+rupee(fare(data.settings,d,w,book.elements.priority.checked,vehicleType)):'Enter distance, weight and vehicle type (up to 10 kg).';
      };
      book.addEventListener('input',quote);quote();
    }
  }
  panel.addEventListener('click',async e=>{
    if(e.target.closest('.parcel-refresh')){try{await refresh();}catch(err){notice.textContent=err.message;}}
    if(e.target.closest('[data-parcel-read]')){try{await api('/api/parcel-read',{});await refresh();}catch(err){notice.textContent=err.message;}}
    const gps=e.target.closest('button.parcel-gps');
    if(gps){
      if(!navigator.geolocation){notice.textContent='Location is unavailable. Allow location permission.';return;}
      if(activeGps!==null){stopGps();gps.textContent='Start live GPS (while app open)';notice.textContent='Location sharing stopped.';return;}
      gps.disabled=true;
      gpsParcelId=gps.dataset.id;
      let lastSent=0, posting=false;
      activeGps=navigator.geolocation.watchPosition(async position=>{
        if(posting||Date.now()-lastSent<12000)return;
        lastSent=Date.now();posting=true;
        try{
          await api('/api/parcel-action',{id:gpsParcelId,action:'location',lat:position.coords.latitude,lng:position.coords.longitude});
          notice.textContent='Live GPS on. Last location shared at '+new Date().toLocaleTimeString('en-IN');
        }catch(err){notice.textContent=err.message;}
        finally{posting=false;gps.disabled=false;}
      },err=>{notice.textContent=err.message;stopGps();gps.disabled=false;gps.textContent='Start live GPS (while app open)';},{enableHighAccuracy:true,timeout:15000,maximumAge:8000});
      gps.disabled=false;
      gps.textContent='Stop live GPS';
      notice.textContent='Location sharing on while this page remains open.';
    }
  });
  panel.addEventListener('toggle',async e=>{
    const details=e.target.closest('.parcel-details');
    if(!details?.open)return;
    try{
      const extra=await api('/api/parcel-details',{id:details.dataset.id});
      details.querySelector('.parcel-extra').innerHTML=`<h4>Timeline</h4>${extra.timeline.map(t=>`<p>${clean(statuses[t.status]||t.status)} · ${new Date(t.created_at).toLocaleString('en-IN')}</p>`).join('')}<h4>Messages</h4>${extra.messages.map(m=>`<p><strong>${clean(m.name)}</strong>: ${clean(m.message)}</p>`).join('')||'<p>No messages yet.</p>'}${extra.review?`<p>Rating: ${clean(extra.review.rating)} / 5</p>`:''}`;
    }catch(err){notice.textContent=err.message;}
  },true);
  panel.addEventListener('submit',e=>{
    const form=e.target;
    if(form.matches('#parcel-booking-form')){
      handleSubmit(e,async values=>{
        await api('/api/parcel-book',{
          ...values,priority:form.elements.priority.checked,policyAccepted:form.elements.policyAccepted.checked
        });
        await refresh();
        const first=contents.querySelector('.parcel-codes');if(first)first.scrollIntoView({block:'center',behavior:'smooth'});
        notice.textContent='Parcel booked. Both pickup and delivery codes are shown in your booking history.';
      });return;
    }
    if(form.matches('.parcel-settings-form')){
      handleSubmit(e,async values=>{await api('/api/parcel-settings',Object.fromEntries(Object.entries(values).map(([k,v])=>[k,Number(v)])));await refresh();});return;
    }
    if(form.matches('.parcel-action-form')){
      handleSubmit(e,async values=>{await api('/api/parcel-action',{...values,id:form.dataset.id,action:form.dataset.action,rating:values.rating?Number(values.rating):undefined});await refresh();});
    }
  });
  refresh().catch(error=>{notice.textContent=error.message;});
  return {refresh};
}
export function mountParcelPanel(root,role){return mainPanel(role,root);}
