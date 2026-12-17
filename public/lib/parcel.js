import {liveCaptainMap,mountLiveCaptainMaps} from '/lib/live-captain-map.js';
import {requireCaptainPhoto} from '/lib/captain-live-photo.js';
import {mountRidePlaces,placeField} from '/lib/ride-place-picker.js';
import {inJaipur} from '/lib/jaipur-zone.js';
import {api,escape,rupee,handleSubmit} from '/lib/ui.js';
const statuses={requested:'Awaiting assignment',assigned:'Captain assigned',accepted:'Captain accepted',picked_up:'Picked up',in_transit:'On the way',delivered:'Delivered',cancelled:'Cancelled',disputed:'Disputed'};
const vehicleLabels={bike:'Bike',auto:'Auto',tuktuk:'Tuk Tuk / Loader',mini_truck:'Mini truck',big_truck:'Big truck'};
const clean=v=>escape(v??'');
const geoLink=(lat,lng)=>`https://www.openstreetmap.org/?mlat=${encodeURIComponent(lat)}&mlon=${encodeURIComponent(lng)}#map=16/${encodeURIComponent(lat)}/${encodeURIComponent(lng)}`;
let activeGps=null;
let gpsParcelId=null;
let captainGps=null;
let heartbeatTimer=null;
function stopHeartbeat(){if(heartbeatTimer!==null)clearInterval(heartbeatTimer);heartbeatTimer=null;}
function startHeartbeat(){
  stopHeartbeat();
  heartbeatTimer=setInterval(()=>{if(!document.hidden)api('/api/parcel-presence',{action:'heartbeat'}).catch(()=>{});},30000);
}
function stopGps(){if(activeGps!==null&&navigator.geolocation){navigator.geolocation.clearWatch(activeGps);}activeGps=null;gpsParcelId=null;}
function stopCaptainGps(){if(captainGps!==null&&navigator.geolocation)navigator.geolocation.clearWatch(captainGps);captainGps=null;}
window.addEventListener('pagehide',()=>{stopGps();stopCaptainGps();stopHeartbeat();});
const policy='Parcels must weigh 10 kg or less, be safe and legal, and fit securely inside the selected vehicle. Do not send cash, jewellery, precious metals, weapons, explosives, drugs, alcohol, hazardous/flammable items, medicines, animals, or other illegal or high-value prohibited items. Sender is responsible for accurate item disclosure and secure packing.';
function vehicleOptions(selected='bike'){
  return Object.entries(vehicleLabels).map(([value,label])=>`<option value="${value}" ${value===selected?'selected':''}>${label}</option>`).join('');
}
function renderNotes(data){
  const unread=data.notifications.filter(n=>!n.is_read).length;
  return `<details class="parcel-notifications"><summary>Notifications ${unread?'('+unread+' new)':''}</summary><div class="parcel-note-list">${data.notifications.map(n=>`<p class="${n.is_read?'':'unread'}"><small>${new Date(n.created_at).toLocaleString('en-IN')}</small> ${clean(n.message)}</p>`).join('')||'No notifications.'}</div><button class="button secondary" data-parcel-read type="button">Mark notifications read</button></details>`;
}
function renderBookingForm(s){
  return `<section class="card parcel-create"><header class="parcel-screen-title"><h2>Send a parcel</h2><p>Delivery within Jaipur</p></header>
    <form id="parcel-booking-form" class="parcel-form">
      ${placeField('pickup','Pickup address','Enter Jaipur pickup')}
      ${placeField('drop','Delivery address','Enter Jaipur delivery address')}
      
      <input type="hidden" name="pickupLat"><input type="hidden" name="pickupLng">
      <input type="hidden" name="distance"><p class="parcel-route-status" role="status">Choose pickup and delivery locations.</p>
      <label>Vehicle type<select name="vehicleType" required>${vehicleOptions('bike')}</select></label>
      <label>Parcel contents<input name="description" required minlength="3" maxlength="160" placeholder="e.g. clothes, documents"></label>
      <label>Weight (kg, maximum 10)<input name="weight" type="number" required min="0.1" max="10" step="0.1"></label>
      <label>Receiver name<input name="receiverName" required minlength="2" maxlength="90"></label>
      <label>Receiver mobile number<input name="receiverPhone" required inputmode="numeric" pattern="[6-9][0-9]{9}" maxlength="10"></label>
      <label class="check"><input name="priority" type="checkbox"> Priority delivery (+${rupee(s.priority_surcharge)})</label>
      <div class="parcel-quote" id="parcel-quote">Enter distance, weight and vehicle type to see the estimated fare.</div>
      
      <details><summary>Parcel safety policy</summary><p>${policy}</p></details>
      <label class="check"><input type="checkbox" name="policyAccepted" required> I have read and accept the parcel safety policy.</label>
      <p class="form-error" role="alert"></p><button class="button primary" type="submit">Send parcel</button>
    </form><p class="parcel-code-result" role="status" id="parcel-created"></p></section>`;
}
function mountParcelRoute(form){
  mountRidePlaces(form);
  const status=form.querySelector('.parcel-route-status');
  let sequence=0;
  function reset(){
    sequence++;
    form.elements.distance.value='';
    status.textContent='Choose pickup and delivery locations.';
    form.dispatchEvent(new Event('input'));
  }
  async function calculate(){
    reset();
    const {pickupLat,pickupLng,drop,distance}=form.elements;
    const {placeLat,placeLng}=drop.dataset;
    if(!inJaipur(pickupLat.value,pickupLng.value)||!inJaipur(placeLat,placeLng))return;
    const started=sequence;
    status.textContent='Calculating road distance…';
    try{
      const route=await api('/api/ride-road-estimate',{
        pickupLat:pickupLat.value,pickupLng:pickupLng.value,destination:drop.value,destinationLat:placeLat,destinationLng:placeLng
      });
      if(started!==sequence||!form.isConnected)return;
      distance.value=route.distanceKm;
      status.textContent=route.distanceKm+' km · '+route.etaMinutes+' min estimate';
      form.dispatchEvent(new Event('input'));
    }catch(error){if(started===sequence)status.textContent=error.message;}
  }
  for(const name of ['pickup','drop']){
    form.elements[name].addEventListener('input',reset);
    form.elements[name].addEventListener('change',calculate);
  }
}
function fare(s,d,w,priority,vehicleType){
  const addon={bike:s.bike_surcharge||0,auto:s.auto_surcharge||0,tuktuk:s.tuktuk_surcharge||0,mini_truck:s.mini_truck_surcharge||0,big_truck:s.big_truck_surcharge||0}[vehicleType]||0;
  return s.base_fare+Math.max(0,Math.ceil(d-s.included_km))*s.per_km+(w>5?s.medium_surcharge:0)+(priority?s.priority_surcharge:0)+addon;
}
function route(p){return `<strong>${clean(p.pickup_address)} → ${clean(p.drop_address)}</strong>`;}
function codes(p){return `<div class="parcel-codes"><p>Pickup code: <strong>${clean(p.pickup_code)}</strong></p><p>Delivery code: <strong>${clean(p.delivery_code)}</strong></p><small>Only give the pickup code when the captain collects your parcel, and the delivery code after the receiver confirms delivery. Do not share both codes together.</small></div>`;}
function captainOptions(p,data){
  return (data.captains||[])
    .filter(c=>c.status==='active'&&c.captain_available&&c.documents_complete&&(!p.vehicle_type||c.vehicle_type===p.vehicle_type))
    .map(c=>`<option value="${clean(c.id)}" ${c.id===p.captain_id?'selected':''}>${clean(c.name)} - ${clean(c.city)} - ${clean(vehicleLabels[c.vehicle_type]||c.vehicle_type||'Vehicle pending')}</option>`).join('');
}
function actions(p,role,data){
  const id=clean(p.id);
  let html='';
  if(role==='admin'&&['requested','assigned','accepted'].includes(p.status))html+=`<form class="parcel-action-form" data-id="${id}" data-action="assign"><label>Assign approved captain (${clean(vehicleLabels[p.vehicle_type]||p.vehicle_type)})<select name="captainId" required><option value="">Choose captain</option>${captainOptions(p,data)}</select></label><button class="button secondary">Assign / Reassign</button></form>`;
  if(role==='picker'&&p.status==='assigned')html+=`<form class="parcel-action-form" data-id="${id}" data-action="accept"><button class="button primary">Accept delivery</button></form><form class="parcel-action-form" data-id="${id}" data-action="decline"><button class="button secondary">Decline</button></form>`;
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
    ${role==='picker'? `<ol class="ride-offer-places"><li><small>Pickup</small><strong>${clean(p.pickup_address)}</strong></li><li><small>Delivery</small><strong>${clean(p.drop_address)}</strong></li></ol>`:`<p>${route(p)}</p>`}<div class="parcel-meta"><span>Parcel: ${clean(p.weight_kg)} kg</span><span>${rupee(p.fare)}</span><span>${clean(p.description)}</span></div>
    <p>Vehicle: ${clean(vehicleLabels[p.vehicle_type]||p.vehicle_type||'Bike')}</p>
    ${role==='admin'?`<p>Customer: ${clean(p.customer_name)} · ${clean(p.customer_phone)}</p>`:''}
    <p>Captain: ${clean(p.captain_name||'Finding a Captain')}</p>
    ${role==='customer'&&['accepted','picked_up','in_transit'].includes(p.status)?liveCaptainMap(clean(p.id)):''}
    ${gps&&role!=='customer'?`<p><a href="${geoLink(p.captain_lat,p.captain_lng)}" target="_blank" rel="noopener">View latest captain location on map</a> <small>Updated ${new Date(p.location_updated_at).toLocaleTimeString('en-IN')}</small></p>`:''}
    ${role==='customer'?codes(p):''}
    ${p.status==='delivered'?`<button type="button" class="button secondary parcel-print-receipt" data-id="${clean(p.id)}">Print delivery record</button>`:''}
    ${actions(p,role,data)}
    ${role==='admin'&&!['accepted','picked_up','in_transit'].includes(p.status)?`<button type="button" class="button secondary" data-delete-parcel="${clean(p.id)}">Delete test parcel</button>`:''}
    <details class="parcel-details" data-id="${clean(p.id)}"><summary>Timeline & in-app support</summary><div class="parcel-extra">Open to view timeline and messages.</div><form class="parcel-action-form" data-id="${clean(p.id)}" data-action="message"><label>Message (visible to Admin, customer and assigned captain)<input maxlength="1000" name="message" required></label><button class="button secondary">Send message</button></form></details>
  </article>`;
}
function adminView(data){
  const s=data.settings;
  const captains=data.captains||[];
  const online=captains.filter(c=>c.status==='active'&&c.captain_available);
  const offline=captains.filter(c=>!(c.status==='active'&&c.captain_available));
  const live=data.parcels.filter(p=>p.captain_lat!=null&&p.captain_lng!=null&&['assigned','accepted','picked_up','in_transit'].includes(p.status));
  const revenue=data.parcels.filter(p=>p.status==='delivered').reduce((total,p)=>total+Number(p.fare||0),0);
  const commission=data.parcels.filter(p=>p.status==='delivered').reduce((total,p)=>total+Number(p.commission||0),0);
  const openDisputes=data.disputes?.filter(d=>d.status==='open').length||0;
  return `<div class="parcel-admin-meta parcel-compact-metrics"><div class="card"><strong>${data.parcels.length}</strong><small>Total orders</small></div><div class="card"><strong>${rupee(revenue)}</strong><small>Delivered value</small></div><div class="card"><strong>${rupee(commission)}</strong><small>Commission (recorded)</small></div><div class="card"><strong>${online.length}</strong><small>Online Captains</small></div></div>
    <nav class="parcel-admin-tabs" aria-label="Parcel management tabs">
      <button type="button" data-parcel-tab="orders">Orders <span>${data.parcels.length}</span></button>
      <button type="button" data-parcel-tab="pricing">Pricing</button>
      <button type="button" data-parcel-tab="fare">Fare test</button>
      <button type="button" data-parcel-tab="captains">Captains <span>${online.length}</span></button>
      <button type="button" data-parcel-tab="gps">GPS</button>
      <button type="button" data-parcel-tab="disputes">Disputes <span>${openDisputes}</span></button>
    </nav>
    <section class="parcel-tab-panel card" data-parcel-panel="pricing" hidden><div class="parcel-compact-heading"><h3>Set parcel prices</h3><p>Change the rates and tap Save. New bookings will use these prices.</p></div>
      <form class="parcel-settings-form parcel-form">${[
      ['base_fare','Base fare'],['included_km','Included kilometres'],['per_km','Per additional km'],['medium_surcharge','Above 5 kg surcharge'],['priority_surcharge','Priority surcharge'],['bike_surcharge','Bike surcharge'],['auto_surcharge','Auto surcharge'],['tuktuk_surcharge','Tuk Tuk surcharge'],['mini_truck_surcharge','Mini truck surcharge'],['big_truck_surcharge','Big truck surcharge'],['commission_pct','Commission percentage']
    ].map(([name,label])=>`<label>${label}<input type="number" min="0" max="10000" step="1" name="${name}" required value="${s[name]}"></label>`).join('')}<div class="parcel-quote"><strong>Current fare formula</strong><br>Base fare + extra km + heavy parcel surcharge + selected vehicle surcharge + optional priority.</div><button class="button primary">Save pricing</button></form></section>
    <section class="parcel-tab-panel card" data-parcel-panel="fare" hidden><div class="parcel-compact-heading"><h3>Fare calculator</h3><p>Test any distance and vehicle. This will not create a booking.</p></div>
      <div class="parcel-form" id="parcel-fare-simulator"><label>Distance (km)<input name="simDistance" type="number" min="0.1" max="100" step="0.1" value="5"></label><label>Weight (kg)<input name="simWeight" type="number" min="0.1" max="10" step="0.1" value="2"></label><label>Vehicle<select name="simVehicle">${vehicleOptions()}</select></label><label class="check"><input name="simPriority" type="checkbox"> Priority</label><div class="parcel-quote" id="parcel-fare-preview">Edit values to calculate.</div></div></section>
    <section class="parcel-tab-panel card" data-parcel-panel="captains" hidden><div class="parcel-compact-heading"><h3>Available Captains</h3><p>Only approved, online and matching vehicle Captains can be assigned.</p></div>
      ${online.length?`<div class="captain-roster">${online.map(c=>`<p><strong>${clean(c.name)}</strong> · ${clean(vehicleLabels[c.vehicle_type]||c.vehicle_type||'Unknown')} · Online${c.captain_lat!=null&&c.captain_lng!=null?` · <a href="${geoLink(c.captain_lat,c.captain_lng)}" target="_blank" rel="noopener">Last GPS pin</a>`:''}</p>`).join('')}</div>`:'<p>No captain is online right now.</p>'}
      ${offline.length?`<details><summary>Show offline / pending captains (${offline.length})</summary><div class="captain-roster">${offline.map(c=>`<p><strong>${clean(c.name)}</strong> · ${clean(vehicleLabels[c.vehicle_type]||c.vehicle_type||'Unknown')} · ${c.status==='active'?'Offline':'Pending approval'}</p>`).join('')}</div></details>`:''}
</section>
    <section class="parcel-tab-panel card" data-parcel-panel="gps" hidden><div class="parcel-compact-heading"><h3>Live GPS sharing</h3><p>Location is available when Captain has enabled location sharing.</p></div>
      ${live.length?live.map(p=>`<p><strong>${clean(p.captain_name)}</strong> · ${clean(vehicleLabels[p.vehicle_type]||p.vehicle_type)} · ${clean(p.id)} · <a href="${geoLink(p.captain_lat,p.captain_lng)}" target="_blank" rel="noopener">View map pin</a> <small>${new Date(p.location_updated_at).toLocaleString('en-IN')}</small></p>`).join(''):'<p>No live GPS locations yet.</p>'}
      <small>GPS updates only when the captain has allowed location and the panel is open.</small>
</section>
    <section class="parcel-tab-panel card" data-parcel-panel="disputes" hidden><div class="parcel-compact-heading"><h3>Customer & Captain disputes</h3><p>Open a complaint to resolve it.</p></div>
      ${(data.disputes||[]).map(d=>`<div class="parcel-dispute"><p><strong>${clean(d.parcel_id)}</strong> · ${clean(d.opened_name)}: ${clean(d.reason)} (${clean(d.status)})</p>${d.status==='open'?`<form class="parcel-action-form" data-id="${clean(d.parcel_id)}" data-action="resolve"><input name="disputeId" type="hidden" value="${clean(d.id)}"><label>Resolution<input name="resolution" required minlength="3" maxlength="800" placeholder="Write solution here"></label><button class="button secondary">Resolve dispute</button></form>`:`<p>Resolution: ${clean(d.resolution)}</p>`}</div>`).join('')||'<p>No disputes.</p>'}
</section>`;
}
function captainView(data){
  const captain=data.captain||{},active=data.parcels.filter(p=>!['cancelled','delivered'].includes(p.status));
  const delivered=data.parcels.filter(p=>p.status==='delivered');
  const gross=delivered.reduce((total,p)=>total+Number(p.fare||0),0);
  const commission=delivered.reduce((total,p)=>total+Number(p.commission||0),0);
  return `<section class="card captain-availability"><h3>My availability</h3><p>Vehicle: ${clean(vehicleLabels[captain.vehicle_type]||captain.vehicle_type||'Not set')}</p>
    <p>Status: <strong>${captain.captain_online?'Online (while panel stays active)':'Offline'}</strong></p>
    <button type="button" class="button ${captain.captain_online?'secondary':'primary'} captain-presence-toggle" data-online="${captain.captain_online?'false':'true'}">Go ${captain.captain_online?'offline':'online'}</button>
    ${captain.captain_online?'<button type="button" class="button secondary captain-location-toggle">Share my location (while app open)</button>':''}
    <small>Online status is required for new parcel assignments. Background location is not available in this web version.</small>
    <div class="parcel-admin-meta"><div class="card"><strong>${active.length}</strong><small>Active jobs</small></div><div class="card"><strong>${delivered.length}</strong><small>Completed</small></div><div class="card"><strong>${rupee(gross-commission)}</strong><small>Estimated net earnings (not paid)</small></div></div>
    <small>Gross ${rupee(gross)} · Commission ${rupee(commission)}. Earnings records are estimates, not proof of payment.</small>
  </section>`;
}
function printParcelReceipt(p){
  const child=window.open('','_blank','width=680,height=780');
  if(!child){return false;}
  child.opener=null;
  const info=[['Parcel ID',p.id],['Status',statuses[p.status]||p.status],['Pickup',p.pickup_address],['Delivery',p.drop_address],['Vehicle',vehicleLabels[p.vehicle_type]||p.vehicle_type||'Bike'],['Weight',String(p.weight_kg)+' kg'],['Contents',p.description],['Captain',p.captain_name||''],['Fare (not a payment receipt)',rupee(p.fare)],['Completed on',p.updated_at?new Date(p.updated_at).toLocaleString('en-IN'):'']];
  child.document.write('<!doctype html><html><head><title>MoveRoute delivery record</title><meta charset="utf-8"><style>body{font-family:Arial,sans-serif;max-width:620px;margin:40px auto;padding:20px;color:#18233a}h1{font-size:22px}table{width:100%;border-collapse:collapse}td{padding:12px 8px;border-bottom:1px solid #dde3e9}td:first-child{width:180px;color:#56616e}small{color:#64748b}</style></head><body><h1>MoveRoute – Delivery record</h1><small>Delivery tracking record. Not a tax invoice or proof of payment.</small><table>'+info.map(([label,value])=>'<tr><td>'+clean(label)+'</td><td>'+clean(value)+'</td></tr>').join('')+'</table></body></html>');
  child.document.close();child.focus();child.print();return true;
}
function mainPanel(role,root){
  let data=null;
  let selectedParcelTab='orders';
  const notice=document.createElement('p');notice.className='form-error';notice.setAttribute('role','alert');
  root.innerHTML='<div class="parcel-panel" ><h2>'+(role==='picker'?'Parcel requests':role==='admin'?'Small parcel delivery':'Parcel')+'</h2><div class="parcel-controls"><button class="button secondary parcel-refresh" type="button">Refresh</button></div></div>';
  const panel=root.firstElementChild;panel.append(notice);
  const contents=document.createElement('div');panel.append(contents);
  function showParcelTab(){
    contents.querySelectorAll('[data-parcel-panel]').forEach(section=>{section.hidden=section.dataset.parcelPanel!==selectedParcelTab;});
    contents.querySelectorAll('[data-parcel-tab]').forEach(button=>{
      const active=button.dataset.parcelTab===selectedParcelTab;
      button.setAttribute('aria-selected',String(active));
      button.classList.toggle('is-active',active);
    });
  }
  const liveMap=role==='customer'?mountLiveCaptainMaps(root):null;
  let refreshing=false,lastSnapshot='',pollId=null;
  async function refresh({background=false}={}){
    if(refreshing)return;
    if(background){
      if(contents.querySelector('.jaipur-address-search[open]'))return;
      if(document.hidden||root.hidden||!root.isConnected||!contents.isConnected)return;
      // Never steal input focus or close any expanded parcel details while polling.
      if(contents.contains(document.activeElement)&&document.activeElement?.matches('input,textarea,select,button'))return;
      if(contents.querySelector('details[open],dialog[open]'))return;
      // Keep an unfinished parcel booking form intact even after the user blurs a field.
      const draft=contents.querySelector('#parcel-booking-form');
      if(draft&&[...draft.querySelectorAll('input:not([type=hidden]),textarea')].some(el=>el.value?.trim() && !['checkbox','radio'].includes(el.type)))return;
    }
    refreshing=true;
    try{
    const incoming=await api('/api/parcel-list');
    const snapshot=JSON.stringify([incoming.parcels,incoming.settings,incoming.captain?.captain_online,incoming.disputes]);
    if(background&&snapshot===lastSnapshot)return;
    if(background&&contents.contains(document.activeElement)&&document.activeElement?.matches('input,textarea,select,button'))return;
    lastSnapshot=snapshot;
    data=incoming;
    if(role==='picker'&&data.captain?.captain_online){
      await api('/api/parcel-presence',{action:'heartbeat'}).catch(()=>{});
      startHeartbeat();
    }else if(role==='picker'){stopHeartbeat();}
    const activeParcels=role==='admin'?data.parcels:data.parcels.filter(p=>!['delivered','cancelled'].includes(p.status));
    const orders=`<h3>${role==='admin'?'Parcel orders':'Current parcels'} (${activeParcels.length})</h3><div class="parcel-list">${activeParcels.map(p=>parcelCard(p,role,data)).join('')||'<p class="empty">No active parcels</p>'}</div>`;
    const liveHosts=new Map([...contents.querySelectorAll('[data-live-captain]')].map(host=>[host.dataset.liveCaptain,host]));
    contents.innerHTML=role==='admin'
      ?adminView(data)+`<section class="parcel-tab-panel card" data-parcel-panel="orders">${renderNotes(data)}${orders}</section>`
      :renderNotes(data)+(role==='customer'?renderBookingForm(data.settings):'')+(role==='picker'?captainView(data):'')+orders;
    for(const host of contents.querySelectorAll('[data-live-captain]')){
      const existing=liveHosts.get(host.dataset.liveCaptain);
      if(existing)host.replaceWith(existing);
    }
    liveMap?.refresh();
    if(role==='admin')showParcelTab();
    const simulator=contents.querySelector('#parcel-fare-simulator');
    if(simulator){
      const updateQuote=()=>{
        const d=Number(simulator.querySelector('[name=simDistance]').value),w=Number(simulator.querySelector('[name=simWeight]').value);
        const type=simulator.querySelector('[name=simVehicle]').value,priority=simulator.querySelector('[name=simPriority]').checked;
        const result=simulator.querySelector('#parcel-fare-preview');
        if(!(d>0&&d<=100&&w>0&&w<=10)){result.textContent='Enter valid distance and weight.';return;}
        const price=fare(data.settings,d,w,priority,type),pct=Number(data.settings.commission_pct||0);
        result.textContent='Customer fare: '+rupee(price)+' · Platform commission: '+rupee(Math.round(price*pct/100))+' · Captain share: '+rupee(price-Math.round(price*pct/100));
      };
      simulator.addEventListener('input',updateQuote);updateQuote();
    }
    const book=contents.querySelector('#parcel-booking-form');
    if(book){
      mountParcelRoute(book);
      const quote=()=>{
        const d=Number(book.elements.distance.value),w=Number(book.elements.weight.value),vehicleType=book.elements.vehicleType.value;
        book.querySelector('#parcel-quote').textContent=d>0&&w>0&&w<=10?'Estimated fare: '+rupee(fare(data.settings,d,w,book.elements.priority.checked,vehicleType)):'Enter distance, weight and vehicle type (up to 10 kg).';
      };
      book.addEventListener('input',quote);quote();
    }
    } finally { refreshing=false; }
  }
  panel.addEventListener('click',async e=>{
    const remove=e.target.closest('[data-delete-parcel]');
    if(remove){
      const id=remove.dataset.deleteParcel;
      const confirmId=window.prompt('Permanently delete this test parcel? Type the parcel ID to confirm:',id);
      if(confirmId!==id)return;
      remove.disabled=true;
      try{await api('/api/admin-manage',{action:'delete-parcel',id,confirmId});await refresh();}
      catch(error){notice.textContent=error.message;}
      finally{if(remove.isConnected)remove.disabled=false;}
      return;
    }
    const tabButton=e.target.closest('[data-parcel-tab]');
    if(tabButton&&role==='admin'){
      selectedParcelTab=tabButton.dataset.parcelTab;
      showParcelTab();
      return;
    }
    const receipt=e.target.closest('.parcel-print-receipt');
    if(receipt){
      const selected=data?.parcels?.find(p=>p.id===receipt.dataset.id);
      if(selected?.status==='delivered'&&!printParcelReceipt(selected))notice.textContent='Allow pop-ups to print the delivery record.';
      return;
    }

    const presence=e.target.closest('.captain-presence-toggle');
    if(presence){
      try{
        presence.disabled=true;
        const online=presence.dataset.online==='true';
        if(online)await requireCaptainPhoto();
        await api('/api/parcel-presence',{action:'online',online});
        if(!online){stopCaptainGps();stopGps();stopHeartbeat();}
        await refresh();
        notice.textContent=online?'You are online and eligible for Admin assignments.':'You are offline. Existing assigned jobs remain visible.';
      }catch(err){notice.textContent=err.message;presence.disabled=false;}
      return;
    }
    const locationToggle=e.target.closest('.captain-location-toggle');
    if(locationToggle){
      if(captainGps!==null){stopCaptainGps();locationToggle.textContent='Share my location (while app open)';notice.textContent='Location sharing stopped.';return;}
      if(!navigator.geolocation){notice.textContent='GPS permission is unavailable in this browser.';return;}
      locationToggle.textContent='Stop location sharing';
      let posting=false,lastSent=0;
      captainGps=navigator.geolocation.watchPosition(async pos=>{
        if(posting||Date.now()-lastSent<12000)return;
        lastSent=Date.now();posting=true;
        try{await api('/api/parcel-presence',{action:'location',lat:pos.coords.latitude,lng:pos.coords.longitude});notice.textContent='My location updated at '+new Date().toLocaleTimeString('en-IN');}
        catch(err){notice.textContent=err.message;}finally{posting=false;}
      },err=>{stopCaptainGps();notice.textContent=err.message;locationToggle.textContent='Share my location (while app open)';},{enableHighAccuracy:true,maximumAge:8000,timeout:15000});
      notice.textContent='Location sharing started. Keep this app open.';
      return;
    }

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
        const dropLat=form.elements.drop.dataset.placeLat,dropLng=form.elements.drop.dataset.placeLng;
        if(!values.distance||!inJaipur(values.pickupLat,values.pickupLng)||!inJaipur(dropLat,dropLng)){
          throw Error('Select Jaipur pickup and delivery points and wait for the route.');
        }
        await api('/api/parcel-book',{
          ...values,dropLat,dropLng,priority:form.elements.priority.checked,policyAccepted:form.elements.policyAccepted.checked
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
  if(role==='customer'||role==='picker'){
    pollId=setInterval(()=>{void refresh({background:true}).catch(()=>{});
      if(!document.hidden&&!root.hidden)void api('/api/parcel-dispatch',{}).catch(()=>{});
    },15000);
    window.addEventListener('pagehide',()=>{clearInterval(pollId);stopHeartbeat();stopGps();stopCaptainGps();},{once:true});
  }
  return {refresh};
}
export function mountParcelPanel(root,role){return mainPanel(role,root);}
