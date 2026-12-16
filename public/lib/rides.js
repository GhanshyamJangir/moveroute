import {api,escape,rupee} from '/lib/ui.js';
import {inJaipur} from '/lib/jaipur-zone.js';
import {mountRidePlaces,placeField} from '/lib/ride-place-picker.js';
/* MR_CAPTAIN_IDLE_MAP */
import {mountCaptainIdleMap} from '/lib/captain-idle-map.js';
const clean=value=>escape(value??'');
const labels={bike:'Bike',auto:'Auto / Tuk Tuk',cab:'Cab'};
const vehicleArt={bike:'🏍️',auto:'🛺',cab:'🚕'};
const statuses={scheduled:'Scheduled',searching:'Finding Captain',offered:'Request sent to Captain',accepted:'Captain accepted',arrived:'Captain arrived',in_progress:'Ride in progress',completed:'Ride completed',cancelled:'Cancelled'};
const activeStatuses=new Set(['scheduled','searching','offered','accepted','arrived','in_progress']);
const mapLink=(lat,lng)=>`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(lat+','+lng)}`;
const routeLink=(from,to)=>`https://www.google.com/maps/dir/?api=1&origin=${encodeURIComponent(from)}&destination=${encodeURIComponent(to)}&travelmode=driving`;
const pickupNavigation=(pickup)=>`https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(pickup)}&travelmode=driving&dir_action=navigate`;

// Audio on mobile browsers can be played only after a user gesture.
// Keep the sound short and self-contained; never include downloaded audio or third-party services.
function makeRideBuzzer(){
  let context=null,armed=false;
  async function arm(){
    const Constructor=window.AudioContext||window.webkitAudioContext;
    if(!Constructor)return false;
    try{
      context ||= new Constructor();
      await context.resume();
      armed=context.state==='running';
    }catch{armed=false;}
    return armed;
  }
  function ring(){
    if(!armed||!context||context.state!=='running')return false;
    try{
      const now=context.currentTime;
      for(let i=0;i<3;i++){
        const start=now+i*.42;
        const oscillator=context.createOscillator();
        const gain=context.createGain();
        oscillator.type='sine';
        oscillator.frequency.setValueAtTime(i===1?740:940,start);
        gain.gain.setValueAtTime(.0001,start);
        gain.gain.exponentialRampToValueAtTime(.15,start+.025);
        gain.gain.exponentialRampToValueAtTime(.0001,start+.30);
        oscillator.connect(gain);gain.connect(context.destination);
        oscillator.start(start);oscillator.stop(start+.33);
        oscillator.onended=()=>{oscillator.disconnect();gain.disconnect();};
      }
      if(navigator.vibrate)navigator.vibrate([220,130,220,130,220]);
      return true;
    }catch{return false;}
  }
  function close(){if(context){context.close().catch(()=>{});context=null;}armed=false;}
  return {arm,ring,close,isArmed:()=>armed};
}

function findingVisual(label='Finding your Captain…',subtitle=''){
  return `<div class="ride-finding" role="status" aria-live="polite">
    <div class="ride-finding-radar" aria-hidden="true"><span class="ride-radar-ring ride-radar-one"></span><span class="ride-radar-ring ride-radar-two"></span><span class="ride-radar-dot"></span></div>
    <div class="ride-finding-copy"><strong>${clean(label)}</strong>${subtitle?`<span>${clean(subtitle)}</span>`:''}<span class="ride-finding-dots" aria-hidden="true"><i></i><i></i><i></i></span></div>
  </div>`;
}

function quote(s,type,d){return Math.max(Number(s[`${type}_minimum`]),Number(s[`${type}_base`])+Math.max(0,Math.ceil(d-Number(s.included_km)))*Number(s[`${type}_per_km`]));}
function recentDestinations(rides){
  const destinations=new Map();
  for(const ride of rides){
    const address=ride.drop_address?.trim();
    if(ride.status!=='completed'||!address||/^[-\d.]+,\s*[-\d.]+$/.test(address))continue;
    const key=address.toLowerCase();
    if(!destinations.has(key))destinations.set(key,address);
    if(destinations.size===5)break;
  }
  return [...destinations.values()];
}
function customerForm(rides){
  const recent=recentDestinations(rides);
  return `<section class="card ride-book-panel">
  <form id="ride-book-form" class="ride-form">
   <section class="ride-address-step" aria-label="Ride addresses">
     ${placeField('pickup','Pickup','Enter pickup location')}
     ${placeField('drop','Drop','Where to?')}
     <button class="button primary ride-vehicle-next" type="button" hidden>Choose vehicle</button>
     ${recent.length?`<div class="ride-recent"><h3>Recent destinations</h3><ul>${recent.map(address=>`<li><button type="button" data-ride-recent="${clean(address)}">${clean(address)}</button></li>`).join('')}</ul></div>`:''}
   </section>
   <section class="ride-vehicle-step" aria-labelledby="ride-vehicle-title" hidden>
   <div class="ride-vehicle-head"><button type="button" class="button secondary ride-vehicle-back">‹ Back</button><h2 id="ride-vehicle-title" tabindex="-1">Choose a vehicle</h2></div>
   <div class="ride-trip-preview">
     <p class="ride-selected-route"></p>
     <p class="ride-trip-time" data-ride-trip-time role="status"></p>
   </div>
   <p class="ride-place-status" role="status"></p>
   <input type="hidden" name="pickupLat"><input type="hidden" name="pickupLng">
   <label>Distance (km)<input name="distance" type="number" min="0.1" max="100" step="0.1" required placeholder="Enter approximate road km"></label>
   <fieldset class="ride-vehicle-grid"><legend class="sr-only">Choose vehicle</legend>${Object.entries(vehicleArt).map(([type,icon],index)=>`<label><input type="radio" name="vehicleType" value="${type}" ${index===0?'checked':''}><span aria-hidden="true" class="ride-vehicle-art">${icon}</span><strong>${type==='auto'?'Auto':labels[type]}</strong><span data-ride-fare="${type}">—</span></label>`).join('')}</fieldset>
   <div class="ride-pickup-time"><label>Pickup time<select name="pickupMode"><option value="now">Now</option><option value="later">Schedule</option></select></label><label class="ride-schedule-label" hidden>Scheduled pickup<input name="scheduledAt" type="datetime-local"></label></div>
   <a class="button secondary ride-preview-route" href="https://www.google.com/maps" target="_blank" rel="noopener">Check route in Google Maps</a>
   <label class="check"><input type="checkbox" name="consent" required> Confirm details</label>
   <button class="button primary ride-book-button" type="submit">Book ride</button><p role="alert" class="form-error"></p>
   </section>
  </form></section>`;}
function cancellationFields(role){
  const reasons=role==='picker'
    ?['Passenger unavailable','Pickup location is incorrect','Vehicle issue','Emergency']
    :['Plans changed','Captain is taking too long','Pickup or destination is incorrect','Booked by mistake'];
  return `<label>Cancellation reason<select name="reason" required><option value="">Select a reason</option>${reasons.map(reason=>`<option>${reason}</option>`).join('')}<option value="other">Other</option></select></label><label data-cancel-detail hidden>Other reason<input name="reasonDetail" minlength="3" maxlength="300" disabled></label>`;
}
function rideActions(r,role){
  const id=clean(r.id);
  let html='';
  if(role==='picker'&&r.status==='offered')html+=`<div class="ride-action-row ride-offer-actions"><form class="ride-action" data-id="${id}" data-action="accept"><button class="button primary">Accept ride</button></form><form class="ride-action" data-id="${id}" data-action="decline"><button class="button secondary">Decline</button></form></div>`;
  if(role==='picker'&&r.status==='accepted')html+=`<form class="ride-action" data-id="${id}" data-action="arrive"><button class="button primary">I have arrived at pickup</button></form>`;
  if(role==='picker'&&r.status==='arrived')html+=`<form class="ride-action" data-id="${id}" data-action="start"><label>6-digit pickup code<input name="code" type="text" pattern="[0-9]{6}" inputmode="numeric" minlength="6" maxlength="6" placeholder="Enter 6 digits" required autocomplete="one-time-code"></label><p class="ride-code-feedback" role="alert" aria-live="assertive"></p><button class="button primary">Verify & start</button></form>`;
  if(role==='picker'&&['accepted','arrived'].includes(r.status))html+=`<form class="ride-action" data-id="${id}" data-action="captain_cancel">${cancellationFields(role)}<button class="button secondary">Cancel and reassign</button></form>`;
  if(role==='picker'&&r.status==='in_progress')html+=`<form class="ride-action" data-id="${id}" data-action="finish"><button class="button primary" type="submit">Complete ride</button><p class="ride-code-feedback" role="alert"></p></form>`;
  if(role==='picker'&&r.status==='completed'&&r.payment_status!=='collected')html+=`<form class="ride-action ride-payment-form" data-id="${id}" data-action="collect_payment">
    <div class="ride-payment-amount"><span>Collect fare</span><strong>${rupee(r.fare)}</strong></div>
    <label>Payment method<select name="paymentMethod" required><option value="">Choose</option><option value="cash">Cash</option><option value="upi">Direct UPI</option></select></label>
    <button class="button primary" type="submit">Payment received</button><p class="ride-code-feedback" role="alert"></p>
  </form>`;
  if(role!=='picker'&&['scheduled','searching','offered','accepted','arrived'].includes(r.status))html+=`<form class="ride-action" data-id="${id}" data-action="cancel">${cancellationFields(role)}<p class="muted">${r.cancellation_preview_fee?`Estimated cancellation fee: ${rupee(r.cancellation_preview_fee)} (provisional, no online charge). Admin can review valid reasons.`:'Cancellation is free at this stage.'}</p><button class="button secondary">Cancel ride</button></form>`;
  if(role==='admin'&&r.status==='cancelled'&&r.cancellation_fee_status==='provisional')html+=`<form class="ride-action" data-id="${id}" data-action="waive"><p>Provisional fee: ${rupee(r.cancellation_fee)}</p><button class="button secondary">Waive cancellation fee</button></form>`;
  if(role==='customer'&&r.status==='completed'&&r.payment_status==='collected')html+=`<form class="ride-action" data-id="${id}" data-action="rate"><label>Captain rating<select name="rating">${[5,4,3,2,1].map(x=>`<option value="${x}">${x} stars</option>`).join('')}</select></label><label>Comment<input name="comment" maxlength="400"></label><button class="button secondary">Submit rating</button></form>`;
  return html;
}
function rideSupport(r){
  return `<details class="ride-detail" data-ride-id="${clean(r.id)}"><summary>Details & support</summary><div class="ride-detail-content"></div><form class="ride-action" data-id="${clean(r.id)}" data-action="message"><label>Support message<input name="message" maxlength="1000" required></label><button class="button secondary">Send message</button></form></details>`;
}
function rideAddresses(r){
  return `<dl class="ride-addresses">
    <div><dt>From</dt><dd>${clean(r.pickup_address)}</dd></div>
    <div><dt>To</dt><dd>${clean(r.drop_address)}</dd></div>
  </dl>`;
}
function captainOfferSummary(r){
  return `<dl class="ride-offer-summary">
    <div><dt>You → Pickup</dt><dd data-captain-pickup="${clean(r.id)}" role="status">Calculating…</dd></div>
    <div><dt>Pickup → Drop</dt><dd>${clean(r.distance_km)} km</dd></div>
    <div><dt>Ride fare</dt><dd>${rupee(r.fare)}</dd></div>
  </dl>`;
}
function rideCard(r,role){
  const attributes=`data-ride-card-id="${clean(r.id)}" data-ride-status="${clean(r.status)}"`;
  if(role==='picker'&&r.status==='offered')return `<article class="card ride-card ride-offer-card" ${attributes}>
    <div class="ride-offer-top"><span class="badge">New ride</span></div>
    <h3 class="sr-only">New ride · ${clean(r.id)}</h3>
    ${rideAddresses(r)}
    ${captainOfferSummary(r)}
    ${rideActions(r,role)}
    ${rideSupport(r)}
  </article>`;
  return `<article class="card ride-card" ${attributes}><div class="section-title"><h3>${clean(labels[r.vehicle_type])} · ${clean(r.id)}</h3><span class="badge">${clean(statuses[r.status])}</span></div>
   ${role==='customer'&&['accepted','arrived','in_progress'].includes(r.status)?`<div class="ride-live-eta" data-ride-eta="${clean(r.id)}" role="status">${r.status==='arrived'?'Captain has arrived':'Getting your ETA…'}</div>`:''}
   ${rideAddresses(r)}
   ${role==='picker'&&r.status==='accepted'?captainOfferSummary(r):''}
   ${role!=='picker'||r.status!=='accepted'?`<div class="parcel-meta"><span>Estimated fare ${rupee(r.fare)}</span><span>Distance ${clean(r.distance_km)} km</span>${r.scheduled_at?`<span>Pickup ${clean(new Date(r.scheduled_at).toLocaleString('en-IN'))}</span>`:''}</div>`:''}
   ${r.status==='cancelled'?`<p>Cancellation fee: ${rupee(r.cancellation_fee||0)} ${r.cancellation_fee_status==='provisional'?'(provisional, not charged)':r.cancellation_fee_status==='waived'?'(waived)':'(free)'}</p>`:''}
   ${role==='admin'?`<p>Passenger: ${clean(r.customer_name)} · ${clean(r.customer_phone)}</p>`:role==='picker'?`<p>Passenger: ${clean(r.customer_name||'Passenger')}</p>`:''}
   ${role==='customer'?`<p>Captain: ${clean(r.captain_name||'Searching nearby Captains')}</p>`:''}
   ${role==='customer'&&r.captain_vehicle_no?`<p>Vehicle number: ${clean(r.captain_vehicle_no)}</p>`:''}

   ${role==='customer'&&['offered','accepted','arrived'].includes(r.status)?`<div class="parcel-codes"><strong>Ride pickup code: ${clean(r.pickup_code)}</strong></div>`:''}
   ${['accepted','arrived','in_progress'].includes(r.status)?`<div class="ride-map-actions">
   ${role==='customer'&&['accepted','arrived'].includes(r.status)?`<a class="button secondary" href="${routeLink(r.pickup_address,r.drop_address)}" target="_blank" rel="noopener">Google Maps · Route</a>`:''}
   ${role==='customer'&&['accepted','arrived'].includes(r.status)&&r.captain_lat!=null&&r.captain_lng!=null?`<a class="button secondary" href="${mapLink(r.captain_lat,r.captain_lng)}" target="_blank" rel="noopener">Captain location</a>`:''}
   ${role==='picker'?`<a class="button secondary" href="${['accepted','arrived'].includes(r.status)?pickupNavigation(r.pickup_address):routeLink(r.pickup_address,r.drop_address)}" target="_blank" rel="noopener">${['accepted','arrived'].includes(r.status)?'Navigate to pickup':'Navigate to drop'}</a>`:''}</div>`:''}
   ${r.status==='completed'?`<p class="ride-payment-summary">${r.payment_status==='collected'?'Paid · '+(r.payment_method==='upi'?'UPI':'Cash'):'Payment pending'} · ${rupee(r.fare)}</p>`:''}
   ${rideActions(r,role)}
   ${rideSupport(r)}
  </article>`;
}
function adminSettings(s){
  const fields=[['bike_base','Bike base fare'],['bike_per_km','Bike extra km'],['bike_minimum','Bike minimum fare'],['auto_base','Auto base fare'],['auto_per_km','Auto extra km'],['auto_minimum','Auto minimum fare'],['cab_base','Cab base fare'],['cab_per_km','Cab extra km'],['cab_minimum','Cab minimum fare'],['included_km','Included kilometres'],['commission_pct','Platform commission % (max 20)'],['max_search_km','Captain search radius (km)'],['offer_seconds','Captain response timeout (seconds)'],['cancel_free_grace_seconds','Free cancellation after accept (seconds)'],['cancel_percent','Cancellation % (max 10)'],['cancel_fee_cap','Cancellation fee cap (max Rs 100)']];
  return `<section class="card"><h3>Ride pricing & auto-assignment</h3>
    <form class="ride-settings-form ride-form">${fields.map(([name,label])=>`<label>${label}<input type="number" name="${name}" min="0" max="${name==='commission_pct'?20:name==='cancel_percent'?10:name==='cancel_fee_cap'?100:10000}" step="1" value="${s[name]}" required></label>`).join('')}
    <small>Cancellation fee is provisional, capped at ₹100; no automatic payment.</small>
    
    <button class="button primary">Save ride settings</button></form></section>`;
}
/* MR_COMPACT_CAPTAIN_2026 */
function captainAvailability(soundArmed,online){return `<details class="ride-captain-presence"><summary aria-label="Location and sound settings">⚙ Location & sound</summary><div class="ride-presence-top"><span>${online?'Online':'Offline'}</span><span class="ride-sound-status">${soundArmed?'Sound on':'Sound off'}</span></div><div class="ride-action-row"><button type="button" class="button secondary ride-location-start">Share GPS</button><button type="button" class="button secondary ride-sound-enable">${soundArmed?'Test buzzer':'Enable buzzer'}</button></div></details>`;}
export function mountRides(root,role){
  let data=null,pollTimer=null,gpsWatch=null,busy=false,bookingPending=false,actionPending=false;
  let customerDraft=null;
  let lastRenderedHTML=null;
  const actionErrors=new Map();
  let lastOfferSoundAt=0;
  const buzzer=role==='picker'?makeRideBuzzer():null;
  if(role==='picker')window.addEventListener('moveroute:captain-online-tap',()=>{void buzzer.arm();});
  if(role==='picker')root.addEventListener('pointerdown',()=>{if(!buzzer?.isArmed())void buzzer?.arm();},{once:true});
  const alertedOffers=new Set();
  let adminTab='requests';
  let adminPriceRefreshRequested=false;
  root.innerHTML='<section class="ride-workspace"><div class="section-title"><h2>Rides</h2><button class="button secondary ride-refresh" type="button">Refresh</button></div><div class="ride-message" role="status"></div><div class="ride-content"></div></section>';
  const view=root.querySelector('.ride-content'),notice=root.querySelector('.ride-message');
  const idleMap=role==='picker'?mountCaptainIdleMap(root):null;
  let etaRequest=null;
  function showLiveEta(){
    const output=view.querySelector('[data-ride-eta]');
    const ride=data?.rides?.find(item=>item.id===output?.dataset.rideEta);
    if(!ride||ride.status==='arrived'){
      etaRequest?.controller?.abort();
      etaRequest=null;
      return;
    }
    const key=ride.id+':'+ride.status+':'+ride.captain_id;
    if(key!==etaRequest?.key){
      etaRequest?.controller?.abort();
      etaRequest={key,startedAt:0,text:'Getting your ETA…'};
    }
    const state=etaRequest;
    if(output.textContent!==state.text)output.textContent=state.text;
    if(state.controller||Date.now()-state.startedAt<45_000)return;
    const controller=new AbortController();
    state.controller=controller;
    state.startedAt=Date.now();
    const params=new URLSearchParams({etaRideId:ride.id});
    fetch('/api/ride-road-estimate?'+params,{signal:controller.signal,cache:'no-store'})
      .then(async response=>{
        if(!response.ok)throw Error('ETA unavailable');
        const estimate=await response.json();
        if(estimate.stage!==ride.status)return;
        if(Number.isFinite(estimate.etaMinutes)){
          const target=ride.status==='accepted'?'Captain pickup':'Drop';
          state.text=target+' in about '+estimate.etaMinutes+' min';
        }else{
          state.text=estimate.reason==='location_pending'?'Waiting for Captain’s location'
            :estimate.reason==='destination_pending'?'Waiting for the drop location':'ETA temporarily unavailable';
        }
      })
      .catch(()=>{if(!controller.signal.aborted)state.text='ETA temporarily unavailable';})
      .finally(()=>{
        state.controller=null;
        if(etaRequest!==state||controller.signal.aborted||!view.isConnected)return;
        const current=view.querySelector('[data-ride-eta]');
        if(current?.dataset.rideEta===ride.id)current.textContent=state.text;
      });
  }

  const pickupDistances=new Map();
  function showCaptainPickupDistances(){
    const outputs=[...view.querySelectorAll('[data-captain-pickup]')];
    const ids=new Set(outputs.map(output=>output.dataset.captainPickup));
    for(const [id,state] of pickupDistances){
      if(ids.has(id))continue;
      state.controller?.abort();
      pickupDistances.delete(id);
    }
    for(const output of outputs){
      const id=output.dataset.captainPickup;
      const state=pickupDistances.get(id)||{text:'Calculating…',startedAt:0};
      if(output.textContent!==state.text)output.textContent=state.text;
      if(state.controller||Date.now()-state.startedAt<30_000)continue;
      const controller=new AbortController();
      state.controller=controller;
      state.startedAt=Date.now();
      pickupDistances.set(id,state);
      const params=new URLSearchParams({rideId:id,leg:'pickup'});
      fetch('/api/ride-road-estimate?'+params,{signal:controller.signal,cache:'no-store'})
        .then(async response=>{
          if(!response.ok)throw Error('Pickup distance unavailable');
          const estimate=await response.json();
          state.text=Number.isFinite(estimate.distanceKm)?estimate.distanceKm+' km'
            :estimate.reason==='location_pending'?'Waiting for GPS':'Unavailable';
        })
        .catch(()=>{if(!controller.signal.aborted)state.text='Unavailable';})
        .finally(()=>{
          state.controller=null;
          if(controller.signal.aborted||pickupDistances.get(id)!==state)return;
          const current=[...view.querySelectorAll('[data-captain-pickup]')].find(item=>item.dataset.captainPickup===id);
          if(current&&current.textContent!==state.text)current.textContent=state.text;
        });
    }
  }
  const captainPrefs=role==='picker'&&(()=>{try{return JSON.parse(localStorage.getItem('mrCaptainPrefsV1')||'{}')}catch{return {}}})();
  const rememberCaptainPref=(key,value)=>{if(!captainPrefs)return;captainPrefs[key]=value;try{localStorage.setItem('mrCaptainPrefsV1',JSON.stringify(captainPrefs))}catch{}};
  let gpsStarting=false;
  const upiDialog=role==='picker'?document.createElement('dialog'):null;
  if(upiDialog){
    upiDialog.className='ride-upi-dialog';
    upiDialog.setAttribute('aria-label','Pay Captain by UPI');
    upiDialog.innerHTML='<div class="ride-upi-popup"><button class="ride-upi-close" type="button" aria-label="Close">×</button><h3>Scan to pay</h3><strong class="ride-upi-fare"></strong><img class="ride-upi-qr" alt="Captain UPI QR code"><p class="ride-upi-id"></p><button type="button" class="button secondary ride-upi-copy">Copy UPI ID</button><p class="ride-upi-hint">Captain taps Payment received after payment arrives.</p></div>';
    document.body.append(upiDialog);
    upiDialog.querySelector('.ride-upi-close').addEventListener('click',()=>upiDialog.close());
    upiDialog.querySelector('.ride-upi-copy').addEventListener('click',async()=>{
      const id=upiDialog.querySelector('.ride-upi-id').textContent;
      try{await navigator.clipboard.writeText(id);}catch{}
    });
  }
  let selectedUpiId='';
  const paymentMethodDraft=new Map();
  async function showCaptainUpi(form){
    const method=form.elements.paymentMethod;
    try{
      const info=await api('/api/captain-upi');
      if(!info.upiId||!info.hasQr)throw new Error('Add your UPI ID and QR code in Profile first.');
      selectedUpiId=info.upiId;
      const card=form.closest('.ride-card');
      const amount=card?.querySelector('.ride-payment-amount strong')?.textContent||'';
      upiDialog.querySelector('.ride-upi-fare').textContent=amount;
      upiDialog.querySelector('.ride-upi-id').textContent=info.upiId;
      upiDialog.querySelector('.ride-upi-qr').src='/api/captain-upi?image=1&v='+Date.now();
      if(!upiDialog.open)upiDialog.showModal();
    }catch(err){
      selectedUpiId='';
      method.value='';
      paymentMethodDraft.delete(form.dataset.id);
      notice.textContent=err.message;
    }
  }
  root.addEventListener('change',e=>{
    if(e.target?.matches('#ride-book-form select[name="pickupMode"]')){
      const form=e.target.form,shown=e.target.value==='later';
      const label=form.querySelector('.ride-schedule-label');
      if(label)label.hidden=!shown;
      const input=form.elements.scheduledAt;
      if(input){input.required=shown;if(!shown)input.value='';}
      return;
    }
    const method=e.target.closest('.ride-payment-form select[name="paymentMethod"]');
    if(!method)return;
    const form=method.closest('form');
    paymentMethodDraft.set(form.dataset.id,method.value);
    if(method.value==='upi')showCaptainUpi(form);
    else selectedUpiId='';
  });
  // The delegated submit listener receives the workspace as currentTarget, not the form.
  // Always read FormData from event.target (the submitted HTMLFormElement).
  async function submitForm(event,callback){
    event.preventDefault();
    const form=event.target;
    if(!(form instanceof HTMLFormElement))return;
    const button=event.submitter||form.querySelector('[type="submit"]');
    if(button?.disabled)return;
    const alert=form.querySelector('[role="alert"]')||notice;
    if(alert)alert.textContent='';
    if(button)button.disabled=true;
    try{await callback(Object.fromEntries(new FormData(form)),form);}
    catch(error){
      const message=error?.message||'Could not complete this action. Please try again.';
      if(alert)alert.textContent=message;
      if(alert!==notice)notice.textContent=message;
      if(form.matches('.ride-action')){
        actionErrors.set(`${form.dataset.id}:${form.dataset.action}`,message);
        if(form.dataset.action==='start'&&/code|otp|attempt/i.test(message)){
          const codeInput=form.querySelector('input[name="code"]');
          if(codeInput){codeInput.setAttribute('aria-invalid','true');codeInput.value='';codeInput.focus({preventScroll:true});}
        }
      }
    }finally{if(button?.isConnected)button.disabled=false;}
  }

  const refresh=async()=>{
    // Polling must not replace a booking form while the request is in flight.
    if((role==='customer'&&bookingPending)||actionPending||upiDialog?.open)return;
    // MR_ADMIN_PRICING_EDIT_STABLE_V2
    // Pricing is an editor, not a live feed: only manual refresh or save may redraw it.
    if(role==='admin'&&adminTab==='pricing'&&!adminPriceRefreshRequested)return;
    const previous=view.querySelector('#ride-book-form');
    if(role==='customer'&&previous){
      if(previous.querySelector('.jaipur-address-search[open]'))return;
      customerDraft=Object.fromEntries(new FormData(previous));
      customerDraft.consent=previous.elements.consent.checked;
      customerDraft.dropCoordinates={...previous.elements.drop.dataset};
      if(previous.contains(document.activeElement)&&document.activeElement?.matches('input,textarea,select'))return;
    }
    if((role==='picker'||role==='customer')&&view.contains(document.activeElement)&&document.activeElement?.matches('.ride-action input, .ride-action select, .ride-action textarea'))return;
    const incoming=await api('/api/ride-list');
    if(role==='customer'&&bookingPending)return;
    if((role==='picker'||role==='customer')&&view.contains(document.activeElement)&&document.activeElement?.matches('.ride-action input, .ride-action select, .ride-action textarea'))return;
    data=incoming;
    const rides=data.rides||[];
    if(role==='picker') {
      const current=rides.find(r=>['offered','accepted','arrived','in_progress'].includes(r.status));
      idleMap?.update(true,current);
    }
    const count=rides.filter(r=>activeStatuses.has(r.status)||(r.status==='completed'&&r.payment_status!=='collected')).length;
    let html='';
    if(!data.enabled)html+='<p class="ride-disabled-note">Ride booking is currently unavailable.</p>';
    if(role==='customer'){
      if(data.enabled&&count===0)html+=customerForm(rides);
      else if(count>0){
        const active=rides.find(r=>activeStatuses.has(r.status)||(r.status==='completed'&&r.payment_status!=='collected'));
        if(active&&['scheduled','searching','offered'].includes(active.status)){
          html+=findingVisual(active.status==='scheduled'?'Ride scheduled':active.status==='offered'?'Waiting for Captain…':'Finding your Captain…');
        }else if(active?.status==='completed')html+='<p class="ride-callout">Payment pending</p>';
      }
    }
    if(role==='picker'){
      if(data.captainOnline&&captainPrefs?.gps!==false&&gpsWatch===null){void startGpsSharing(false);}
      html+=captainAvailability(buzzer.isArmed(),data.captainOnline);
      const offers=rides.filter(r=>r.status==='offered');
      for(const item of offers){
        if(!alertedOffers.has(item.id)){
          alertedOffers.add(item.id);
          buzzer.ring();
        }
      }
      // Limit retained offer IDs so an always-open page does not grow indefinitely.
      if(alertedOffers.size>80){const old=[...alertedOffers].slice(0,alertedOffers.size-40);old.forEach(id=>alertedOffers.delete(id));}
      if(offers.length&&Date.now()-lastOfferSoundAt>12000&&buzzer.isArmed()){
        buzzer.ring();lastOfferSoundAt=Date.now();
      }
    }
    if(role==='admin'){
      html+=`<div class="parcel-admin-meta"><div class="card"><strong>${rides.length}</strong><small>Total ride bookings</small></div><div class="card"><strong>${count}</strong><small>Active requests</small></div><div class="card"><strong>${data.onlineCaptains}</strong><small>Captains online</small></div><div class="card"><strong>${rupee(rides.filter(r=>r.status==='completed').reduce((t,r)=>t+Number(r.commission),0))}</strong><small>Recorded commission</small></div></div>`;
      html+=`<button class="button secondary ride-report-csv" type="button">Download 90-day report</button>`;
      html+=`<nav class="ride-admin-tabs"><button type="button" class="button ${adminTab==='requests'?'primary':'secondary'}" data-ride-tab="requests">Ride Requests</button><button type="button" class="button ${adminTab==='pricing'?'primary':'secondary'}" data-ride-tab="pricing">Pricing & Dispatch</button></nav>`;
      if(adminTab==='pricing')html+=adminSettings(data.settings);
    }
    const shownRides=role==='admin'?rides:rides.filter(r=>activeStatuses.has(r.status)||(role==='picker'&&r.status==='completed'&&r.payment_status!=='collected')||(role==='customer'&&r.status==='completed'&&r.payment_status!=='collected'));
    if((role!=='admin'||adminTab==='requests')&&(role!=='customer'||shownRides.length))html+=`<h3 class="${role==='admin'?'':'sr-only'}">${role==='picker'?'Rides':role==='customer'?'My ride':'Ride requests'}</h3><div class="ride-cards">${shownRides.map(r=>rideCard(r,role)).join('')||'<p class="empty">No active rides</p>'}</div>`;
    if(role==='customer'&&count===0&&data.enabled&&view.querySelector('#ride-book-form'))return; // MR_STABLE_CUSTOMER_FORM
    if(html===lastRenderedHTML){
      if(role==='customer')showLiveEta();
      if(role==='picker')showCaptainPickupDistances();
      return;
    }
    lastRenderedHTML=html;
    view.innerHTML=html;
    if(role==='customer')showLiveEta();
    if(role==='picker')showCaptainPickupDistances();
    for(const paymentForm of view.querySelectorAll('.ride-payment-form')){
      const stored=paymentMethodDraft.get(paymentForm.dataset.id);
      if(stored)paymentForm.elements.paymentMethod.value=stored;
    }
    for(const activeForm of view.querySelectorAll('.ride-action')){
      const message=actionErrors.get(`${activeForm.dataset.id}:${activeForm.dataset.action}`);
      if(message){
        const feedback=activeForm.querySelector('.ride-code-feedback')||activeForm.querySelector('[role="alert"]');
        if(feedback)feedback.textContent=message;
        else activeForm.insertAdjacentHTML('beforeend',`<p role="alert" class="ride-code-feedback">${clean(message)}</p>`);
      }
    }
    const form=view.querySelector('#ride-book-form');
    if(form){
      mountRidePlaces(form);
      if(role==='customer'&&customerDraft){
        for(const [name,value] of Object.entries(customerDraft)){
          const field=form.elements.namedItem(name);
          if(!field)continue;
          if(field.type==='checkbox')field.checked=Boolean(value);
          else field.value=String(value??'');
        }
        Object.assign(form.elements.drop.dataset,customerDraft.dropCoordinates);
      }
      const addressStep=form.querySelector('.ride-address-step'),vehicleStep=form.querySelector('.ride-vehicle-step');
      const next=form.querySelector('.ride-vehicle-next');
      const ready=()=>inJaipur(form.elements.pickupLat.value,form.elements.pickupLng.value)&&
        inJaipur(form.elements.drop.dataset.placeLat,form.elements.drop.dataset.placeLng);
      function showVehicleStep(show){
        if(show&&!ready())return;
        addressStep.hidden=show;
        vehicleStep.hidden=!show;
        next.hidden=!ready();
        if(show){
          form.querySelector('.ride-selected-route').textContent=form.elements.pickup.value+' → '+form.elements.drop.value;
          form.querySelector('#ride-vehicle-title').focus();
        }else form.querySelector('[data-place-trigger="pickup"]').focus();
      }
      next.hidden=!ready();
      next.addEventListener('click',()=>showVehicleStep(true));
      form.querySelector('.ride-vehicle-back').addEventListener('click',()=>showVehicleStep(false));
      form.querySelector('.ride-recent')?.addEventListener('click',event=>{
        const address=event.target.closest('[data-ride-recent]')?.dataset.rideRecent;
        if(address)form.dispatchEvent(new CustomEvent('moveroute:search-place',{detail:{name:'drop',query:address}}));
      });
      for(const name of ['pickup','drop']){
        form.elements[name].dispatchEvent(new Event('change'));
        form.elements[name].addEventListener('change',()=>{
          next.hidden=!ready();
          if(ready())showVehicleStep(true);
        });
      }
      const showPrice=()=>{
        const d=Number(form.elements.distance.value);
        for(const fare of form.querySelectorAll('[data-ride-fare]')){
          const type=fare.dataset.rideFare;
          const amount=d>0&&d<=100?quote(data.settings,type,d):NaN;
          fare.textContent=Number.isFinite(amount)?rupee(amount):'—';
        }
        form.querySelector('.ride-book-button').textContent=form.elements.pickupMode.value==='later'?'Schedule ride':'Book ride';
      };
      const scheduledVisible=form.elements.pickupMode?.value==='later';
      const schedLabel=form.querySelector('.ride-schedule-label');
      if(schedLabel)schedLabel.hidden=!scheduledVisible;
      if(form.elements.scheduledAt)form.elements.scheduledAt.required=scheduledVisible;
      form.addEventListener('input',()=>{
        showPrice();
        const link=form.querySelector('.ride-preview-route');
        if(link){
          const from=form.elements.pickup.value.trim(),to=form.elements.drop.value.trim();
          link.href=from&&to?routeLink(from,to):'https://www.google.com/maps';
        }
      });
      form.dispatchEvent(new Event('input',{bubbles:false}));
    }
  };
  let lastHeartbeat=0;
  const poll=async()=>{
    if(busy||actionPending||document.hidden||root.hidden||!root.isConnected)return;
    if(role==='admin'&&adminTab==='pricing')return;
    if(role==='picker'&&data?.captainOnline&&Date.now()-lastHeartbeat>30000){
      lastHeartbeat=Date.now();
      await api('/api/parcel-presence',{action:'heartbeat'}).catch(()=>{});
    }
    busy=true;
    try{if(data?.enabled)await api('/api/ride-dispatch',{});await refresh();}
    catch(error){notice.textContent=error.message;}
    finally{busy=false;}
  };
  function startGpsSharing(manual=true){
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
  const stopGps=()=>{if(gpsWatch!==null&&navigator.geolocation)navigator.geolocation.clearWatch(gpsWatch);gpsWatch=null;};
  const stop=()=>{if(pollTimer!==null)clearInterval(pollTimer);pollTimer=null;etaRequest?.controller?.abort();for(const state of pickupDistances.values())state.controller?.abort();stopGps();buzzer?.close();upiDialog?.remove();idleMap?.destroy();};
  window.addEventListener('pagehide',stop,{once:true});
  pollTimer=setInterval(poll,5000);
  root.addEventListener('click',async e=>{
    const b=e.target.closest('button');if(!b)return;
    if(b.matches('.ride-report-csv')){
      b.disabled=true;
      try{
        const response=await api('/api/admin-ride-report');
        const rows=[['Date','Bookings','Completed','Cancelled','Collected Fare INR','Commission INR'],...(response.days||[]).map(r=>[String(r.day).slice(0,10),r.bookings,r.completed,r.cancelled,r.collected_fare,r.commission])];
        const csv=rows.map(row=>row.map(v=>'"'+String(v??'').replaceAll('"','""')+'"').join(',')).join('\r\n');
        const url=URL.createObjectURL(new Blob(['\ufeff'+csv],{type:'text/csv;charset=utf-8'}));
        const link=document.createElement('a');link.href=url;link.download='moveroute-rides-90-days.csv';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
      }catch(error){notice.textContent=error.message;}finally{b.disabled=false;}
      return;
    }
    if(b.matches('.ride-refresh')){customerDraft=null;adminPriceRefreshRequested=true;lastRenderedHTML=null;try{await refresh();}finally{adminPriceRefreshRequested=false;}return;}
    if(b.matches('.ride-sound-enable')){
      rememberCaptainPref('buzzer',true);
      const armed=await buzzer?.arm();
      if(armed){buzzer.ring();notice.textContent='';}
      else notice.textContent='Sound blocked. Check phone media volume, and tap Enable buzzer again.';
      const status=view.querySelector('.ride-sound-status');
      if(status)status.textContent=armed?'🔔 Sound on':'🔕 Sound off';
      b.textContent=armed?'Test buzzer':'Enable buzzer';
      return;
    }
    if(b.dataset.rideTab){adminTab=b.dataset.rideTab;adminPriceRefreshRequested=true;try{await refresh();}finally{adminPriceRefreshRequested=false;}return;}
    if(b.matches('.ride-go-online')){
      // Arm sound synchronously from this user gesture where possible.
      rememberCaptainPref('buzzer',true);
      rememberCaptainPref('gps',true);
      const armPromise=buzzer?.arm();
      try{await api('/api/parcel-presence',{action:'online',online:true});await armPromise;notice.textContent=buzzer?.isArmed()?'':'Sound is unavailable. Open Location & sound.';await poll();}
      catch(err){notice.textContent=err.message;}
      return;
    }
    if(b.matches('.ride-location-start')){
      if(gpsWatch!==null){stopGps();rememberCaptainPref('gps',false);b.textContent='Share GPS';notice.textContent='GPS paused.';return;}
      rememberCaptainPref('gps',true);await startGpsSharing(true);
    }
  });
  root.addEventListener('toggle',async e=>{
    const details=e.target.closest('.ride-detail');
    if(!details?.open)return;
    try{
      const result=await api('/api/ride-details',{id:details.dataset.rideId});
      details.querySelector('.ride-detail-content').innerHTML=`<h4>Timeline</h4>${result.events.map(t=>`<p>${clean(statuses[t.status]||t.status)} · ${new Date(t.created_at).toLocaleString('en-IN')}</p>`).join('')}<h4>Messages</h4>${result.messages.map(m=>`<p><strong>${clean(m.name)}</strong>: ${clean(m.message)}</p>`).join('')||'<p>No messages.</p>'}`;
    }catch(err){notice.textContent=err.message;}
  },true);
  root.addEventListener('change',event=>{
    const choice=event.target.closest('select[name="reason"]');
    if(!choice)return;
    const field=choice.form.elements.reasonDetail;
    const other=choice.value==='other';
    field.disabled=!other;
    field.required=other;
    field.closest('[data-cancel-detail]').hidden=!other;
  });
  root.addEventListener('submit',e=>{
    const form=e.target;
    if(!(form instanceof HTMLFormElement))return;
    e.stopPropagation();
    if(form.matches('#ride-book-form')){
      submitForm(e,async values=>{
        const destinationLat=form.elements.drop.dataset.placeLat,destinationLng=form.elements.drop.dataset.placeLng;
        if(!inJaipur(values.pickupLat,values.pickupLng)||!inJaipur(destinationLat,destinationLng)){
          throw new Error('Choose pickup and drop points within the Jaipur service area.');
        }
        bookingPending=true;
        const existing=notice.querySelector('.ride-finding');
        if(!existing)notice.innerHTML=findingVisual('Finding your Captain…');
        try{
          const created=await api('/api/ride-book',{...values,destinationLat,destinationLng,scheduledAt:values.pickupMode==='later'&&values.scheduledAt?new Date(values.scheduledAt).toISOString():null,consent:form.elements.consent.checked});
          customerDraft=null;
          const active=document.activeElement;
          if(active instanceof HTMLElement)active.blur();
          form.remove(); // Prevent the prior form draft from overwriting the new booking view.
          bookingPending=false;
          await refresh().catch(()=>{notice.textContent='Ride booked ('+created.id+'). Tap Refresh to see matching status.';});
          const result=view.querySelector('.ride-finding');
          if(!result)notice.textContent='Searching. Ride ID: '+created.id;
          else notice.textContent='';
        }catch(error){
          bookingPending=false;
          notice.textContent='';
          throw error;
        }
      });
      return;
    }
    if(form.matches('.ride-settings-form')){
      submitForm(e,async values=>{
        await api('/api/ride-settings',Object.fromEntries(Object.entries(values).map(([k,v])=>[k,Number(v)])));
        notice.textContent='Ride settings saved.';
        adminPriceRefreshRequested=true;
        try{await refresh();}finally{adminPriceRefreshRequested=false;}
      });return;
    }
    if(form.matches('.ride-action')){
      submitForm(e,async values=>{
        if(values.reason==='other')values.reason=values.reasonDetail.trim();
        delete values.reasonDetail;
        actionPending=true;
        try{
        let extra={};
        const isPayment=form.dataset.action==='collect_payment';
        if(isPayment&&values.paymentMethod==='upi'&&!selectedUpiId)throw new Error('Select UPI and display your saved QR before confirming payment.');
        await api('/api/ride-action',{...values,...extra,action:form.dataset.action,id:form.dataset.id,rating:values.rating?Number(values.rating):undefined,paymentReceived:isPayment});
        actionErrors.delete(`${form.dataset.id}:${form.dataset.action}`);
        notice.textContent=form.dataset.action==='accept'?'Ride accepted. Go to pickup.':form.dataset.action==='decline'?'Ride declined.':isPayment?'Payment recorded.':'Ride updated.';
        if(isPayment){
          paymentMethodDraft.delete(form.dataset.id);
          if(upiDialog?.open)upiDialog.close();
          window.dispatchEvent(new CustomEvent('moveroute:payment-collected',{detail:{id:form.dataset.id}}));
        }
        } finally {actionPending=false;}
        await refresh();
      });
    }
  });
  poll();
  return {refresh,stop};
}
