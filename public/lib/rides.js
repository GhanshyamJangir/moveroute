import {adminTools,bookingTools,enhanceActions,searchingTools,trustedContact} from '/lib/trip-tools.js';
import {rideNightQuote,isNightRide} from '/lib/ride-night-fare.js';
import {captainTripEarningsPaise,pickupWaitClock,pickupWaitRatePaise,prepaidRide,rideCollectionPaise,rideFullyPaid,totalRidePaise} from '/lib/ride-trip-fare.js';
import {ratingOptions,ratingTags} from '/lib/rating-feedback.js';
import {rideNavigationFocus} from '/lib/ride-navigation.js';
import {openRazorpay} from '/lib/razorpay-checkout.js';
import {liveCaptainMap,mountLiveCaptainMaps} from '/lib/live-captain-map.js';
import {api,escape,rupee} from '/lib/ui.js';
import {mountActiveTripDialogs} from '/lib/ride-trip-dialogs.js';
import {inJaipur} from '/lib/jaipur-zone.js';
import {mountRidePlaces,placeField} from '/lib/ride-place-picker.js';
/* MR_CAPTAIN_IDLE_MAP */
import {mountCaptainIdleMap} from '/lib/captain-idle-map.js';
import {mountCaptainRidePayment} from '/lib/captain-upi.js';
const tripCurrency=new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR',minimumFractionDigits:0,maximumFractionDigits:2});
const paise=value=>tripCurrency.format(Number(value)/100);
const rideMoney=value=>paise(Math.round(Number(value)*100));
const clean=value=>escape(value??'');
const labels={bike:'Bike',auto:'Auto / Tuk Tuk',cab:'Cab'};
const bookingLabels={bike:'Bike',auto:'Auto',cab:'Cab'};
const showRideDate=date=>date?new Date(date).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'}):'';
const shortAddress=address=>String(address||'').split(',').map(part=>part.trim()).find(Boolean)||'';
const completedRides=rides=>rides.filter(ride=>ride.status==='completed'&&rideFullyPaid(ride));
const pastRides=rides=>rides.filter(ride=>ride.status==='completed'||ride.status==='cancelled');
const vehicleArt={
  bike:'<circle cx="5" cy="17" r="3"/><circle cx="19" cy="17" r="3"/><path d="M5 17l4-7 4 7h6l-4-10h-3m-4 3h5"/>',
  auto:'<circle cx="6" cy="18" r="2"/><circle cx="18" cy="18" r="2"/><path d="M4 16H2v-5l3-5h11l6 6v4h-2m-12 0h8m-9-9-2 5h7V7m1 5h7"/>',
  cab:'<circle cx="6" cy="18" r="2"/><circle cx="18" cy="18" r="2"/><path d="M4 17H2v-5l3-1 2-5h10l2 5 3 1v5h-2M8 17h8M5 11h14"/>'
};
const statuses={awaiting_payment:'Payment pending',scheduled:'Scheduled',searching:'Finding Captain',offered:'Request sent to Captain',accepted:'Captain accepted',arrived:'Captain arrived',in_progress:'Ride in progress',completed:'Ride completed',cancelled:'Cancelled'};
const activeStatuses=new Set(['awaiting_payment','scheduled','searching','offered','accepted','arrived','in_progress']);
const mapLink=(lat,lng)=>`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(lat+','+lng)}`;
const routeLink=(from,to)=>`https://www.google.com/maps/dir/?api=1&origin=${encodeURIComponent(from)}&destination=${encodeURIComponent(to)}&travelmode=driving`;
const pickupNavigation=(pickup)=>`https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(pickup)}&travelmode=driving&dir_action=navigate`;

// Audio on mobile browsers can be played only after a user gesture.
// Keep the sound short and self-contained; never include downloaded audio or third-party services.
function makeRideBuzzer(){
  const native=window.Capacitor?.isNativePlatform?.()&&window.Capacitor.isPluginAvailable?.('MoveRouteCaptain')
    ?window.Capacitor.Plugins?.MoveRouteCaptain||window.Capacitor.registerPlugin?.('MoveRouteCaptain'):null;
  let context=null,armed=false;
  async function arm(){
    if(native){armed=true;return true;}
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
    if(native){if(!document.hidden)void native.ringOffer().catch(()=>{});return true;}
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
  function stop(){if(native)void native.stopOffer().catch(()=>{});}
  function close(){stop();if(context){context.close().catch(()=>{});context=null;}armed=false;}
  return {arm,ring,stop,close,isArmed:()=>Boolean(native)||armed};
}

function recentTrips(rides){
  const trips=new Map();
  for(const ride of rides){
    if(ride.status!=='completed'||!ride.pickup_address||!ride.drop_address||
        !inJaipur(ride.pickup_lat,ride.pickup_lng)||!inJaipur(ride.drop_lat,ride.drop_lng))continue;
    const key=JSON.stringify([ride.pickup_lat,ride.pickup_lng,ride.drop_lat,ride.drop_lng]);
    if(!trips.has(key))trips.set(key,ride);
    if(trips.size===5)break;
  }
  return [...trips.values()];
}
function customerForm(rides,savedPlaces){
  const recent=recentTrips(rides);
  return `<section class="card ride-book-panel">
  <form id="ride-book-form" class="ride-form">
   <div data-city-map></div><section class="ride-address-step" aria-label="Ride addresses">
     <header class="ride-book-heading"><h2>Where are you going?</h2><span>Jaipur</span></header>
     <div class="ride-book-stops">
     ${placeField('pickup','Pickup','Enter pickup location')}
     ${placeField('drop','Drop','Search drop location')}
     </div>
     <button class="button primary ride-vehicle-next" type="button" hidden>Choose vehicle</button>
     <div class="ride-saved-places">${['Home','Work'].map(name=>`<button class="button secondary" type="button" data-ride-place="${name}">${savedPlaces(name)?name:'Add '+name}</button>`).join('')}</div>
     ${recent.length?`<div class="ride-recent"><h3>Recent rides</h3><ul>${recent.map(ride=>`<li><button type="button" data-ride-recent="${clean(ride.id)}">${clean(shortAddress(ride.pickup_address))} → ${clean(shortAddress(ride.drop_address))}</button></li>`).join('')}</ul></div>`:''}
   </section>
   <section class="ride-vehicle-step" aria-labelledby="ride-vehicle-title" hidden>
   <div class="ride-vehicle-head"><button type="button" class="button secondary ride-vehicle-back">‹ Back</button><h2 id="ride-vehicle-title" tabindex="-1">Choose a vehicle</h2></div>
   <div class="ride-trip-preview">
     <div class="ride-selected-route"><strong data-ride-from></strong><strong data-ride-to></strong></div>
     <p class="ride-trip-time" data-ride-trip-time role="status"></p>
   </div>
   <label>Pickup landmark or gate <small>(optional)</small><input name="pickupLandmark" maxlength="120" placeholder="e.g. Gate 2, near the pharmacy"></label>
   <p class="ride-place-status" role="status"></p>
   <input type="hidden" name="pickupLat"><input type="hidden" name="pickupLng">
   <label>Distance (km)<input name="distance" type="number" min="0.1" max="100" step="0.1" required placeholder="Enter approximate road km"></label>
   <fieldset class="ride-vehicle-grid"><legend class="sr-only">Choose vehicle</legend>${Object.entries(vehicleArt).map(([type,icon],index)=>`<label><input type="radio" name="vehicleType" value="${type}" ${index===0?'checked':''}><svg aria-hidden="true" class="ride-vehicle-art" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${icon}</svg><strong>${bookingLabels[type]}</strong><span data-ride-fare="${type}">—</span><small data-pickup-estimate="${type}"></small><span class="ride-choice-dot" aria-hidden="true"></span></label>`).join('')}</fieldset>
   <p class="ride-fare-preview" data-ride-price></p>
   <small>Pickup waiting is free for 3 minutes. After that, each full minute costs ₹1.50 for Bike or ₹3 for Auto and Cab.</small>
   <details class="ride-schedule-choice"><summary>Schedule pickup</summary><div class="ride-pickup-time"><label>Pickup time<select name="pickupMode"><option value="now">Now</option><option value="later">Schedule</option></select></label><label class="ride-schedule-label" hidden>Scheduled pickup<input name="scheduledAt" type="datetime-local"></label></div></details>
   <a class="button secondary ride-preview-route" href="https://www.google.com/maps" target="_blank" rel="noopener">Check route in Google Maps</a>
   <label class="check"><input type="checkbox" name="consent" required> Confirm details</label>
   <div class="ride-confirm-bar"><button class="button primary ride-book-button" type="submit">Book Bike</button><p role="alert" class="form-error"></p></div>
   </section>
  </form></section>`;}
function rideStage(r,role){
  if(r.status==='completed')return role==='picker'?'Collect fare':'Ride complete';
  if(r.status==='accepted')return role==='picker'?'Head to pickup':'Captain on the way';
  if(r.status==='arrived')return role==='picker'?'Ready to start':'Captain is at pickup';
  return statuses[r.status];
}
function tripHistory(rides){
  const history=pastRides(rides);
  if(!history.length)return '';
  return `<section class="ride-history"><h3>Trip history</h3><ul>${history.map(r=>`<li><button type="button" data-ride-history="${clean(r.id)}"><small>${clean(showRideDate(r.created_at))} · ${clean(bookingLabels[r.vehicle_type])} · ${paise(totalRidePaise(r))}</small>${clean(shortAddress(r.pickup_address))} → ${clean(shortAddress(r.drop_address))}<span aria-hidden="true">›</span></button>${inJaipur(r.pickup_lat,r.pickup_lng)&&inJaipur(r.drop_lat,r.drop_lng)?`<button type="button" data-rebook="${clean(r.id)}">Rebook</button>`:''}</li>`).join('')}</ul></section>`;
}
function rideTripSummary(r){
  const distance=r.distance_km==null?NaN:Number(r.distance_km);
  const elapsed=r.trip_duration_seconds==null?NaN:Number(r.trip_duration_seconds);
  const time=Number.isFinite(elapsed)&&elapsed>=0
    ?Math.floor(elapsed/60)+' min'+(elapsed%60?' '+Math.floor(elapsed%60)+' sec':'')
    :'Unavailable';
  const km=Number.isFinite(distance)&&distance>0?distance.toLocaleString('en-IN',{maximumFractionDigits:2})+' km':'Unavailable';
  return `<div class="ride-trip-summary"><div><small>Pickup to drop · route distance</small><strong>${clean(km)}</strong></div><div><small>Trip time</small><strong>${clean(time)}</strong></div></div>`;
}
function rideCompletion(r,failed){
  const paid=rideFullyPaid(r);
  if(r.status==='cancelled')return `<article class="ride-card ride-completion">
    <div class="ride-stage-head"><button type="button" class="ride-stage-back" data-ride-done aria-label="Back to rides">‹</button><h3>Ride cancelled</h3></div>
    ${rideAddresses(r)}
    <p>Cancellation fee ${rupee(r.cancellation_fee||0)}${r.cancellation_fee_status==='provisional'?' · provisional':''}</p>
    ${r.prepaid_refund_pending?'<p>Online refund pending. Contact support with your ride ID.</p>':Number(r.refunded_paise)>0?`<p>Online refund processed · ${rupee(Number(r.refunded_paise)/100)}</p>`:r.payment_method==='wallet'?'<p>Fare returned to your Wallet.</p>':''}
    ${rideSupport(r,'customer')}
  </article>`;
  const back='<button type="button" class="ride-stage-back" data-ride-done aria-label="Back to rides">‹</button>';
  if(paid)return `<article class="ride-card ride-completion" data-ride-card-id="${clean(r.id)}" data-ride-status="completed">
    <div class="ride-stage-head">${back}<h3>${r.rated?'Rating submitted':'Rate your Captain'}</h3></div>
    ${rideTripSummary(r)}
    <p>${r.payment_method==='cash'?'Cash collected':'Total paid'} · ${paise(totalRidePaise(r))}${Number(r.wait_fee_paise)>0?' · Pickup waiting '+paise(r.wait_fee_paise):''}</p>
    ${r.payment_method==='wallet'&&Number(r.fare)*100>totalRidePaise(r)?'<p>Returned to your wallet · '+paise(Number(r.fare)*100-totalRidePaise(r))+'</p>':''}
    ${rideSupport(r,'customer')}
    ${r.rated?'':`<div data-ride-rating>${rideActions(r,'customer')}</div>`}
  </article>`;
  return `<article class="ride-card ride-completion" data-ride-card-id="${clean(r.id)}" data-ride-status="completed">
    <div class="ride-stage-head">${back}<h3>Pay for your ride</h3></div>
    ${rideTripSummary(r)}
    <section class="ride-completion-total"><div><strong>${prepaidRide(r)?'Additional fare due':'Total'}</strong><b>${paise(rideCollectionPaise(r))}</b></div><span>${failed?'Last payment attempt failed':'Payment pending'}</span></section>
    ${Number(r.wait_fee_paise)>0?'<p>Pickup waiting charge · '+paise(r.wait_fee_paise)+'</p>':''}
    ${r.online_payment_pending?`<p>An earlier online checkout is still open. Resolve it before paying separately.</p>
      <button class="button primary" type="button" data-ride-razorpay="${clean(r.id)}">${failed?'Retry earlier payment':'Check earlier payment'}</button>`
      :prepaidRide(r)?'<p>You already paid '+paise(Number(r.fare)*100)+'. Give only the additional fare to your Captain.</p>'
      :'<p>Give this amount to your Captain. They’ll confirm when it is received.</p>'}
  </article>`;
}
function captainNavigate(r){
  const pickup=r.status==='accepted';
  const lat=pickup?r.pickup_lat:r.drop_lat,lng=pickup?r.pickup_lng:r.drop_lng;
  const destination=lat!=null&&lng!=null?lat+','+lng:pickup?r.pickup_address:r.drop_address;
  return `<a class="button secondary" href="${pickupNavigation(destination)}" target="_blank" rel="noopener">Navigate to ${pickup?'pickup':'drop'}</a>`;
}
function cancellationFields(role){
  const reasons=role==='picker'
    ?['Passenger unavailable','Pickup location is incorrect','Vehicle issue','Emergency']
    :['Plans changed','Captain is taking too long','Pickup or destination is incorrect','Booked by mistake'];
  return `<label>Cancellation reason<select name="reason" required><option value="">Select a reason</option>${reasons.map(reason=>`<option>${reason}</option>`).join('')}<option value="other">Other</option></select></label><label data-cancel-detail hidden>Other reason<input name="reasonDetail" minlength="3" maxlength="300" disabled></label>`;
}
function rideActions(r,role,options={}){
  const id=clean(r.id);
  let html='';
  if(role==='picker'&&r.status==='offered')html+=`<div class="ride-action-row ride-offer-actions"><form class="ride-action" data-id="${id}" data-action="accept"><button class="button primary">Accept ride</button></form><form class="ride-action" data-id="${id}" data-action="decline"><button class="button secondary">Decline</button></form></div>`;
  if(role==='picker'&&r.status==='accepted')html+=`<form class="ride-action" data-id="${id}" data-action="arrive"><button class="button primary">I have arrived</button></form>`;
  if(role==='picker'&&r.status==='arrived')html+=`<form class="ride-action" data-id="${id}" data-action="start"><label>Ride start OTP<input class="ride-otp-field" name="code" type="text" pattern="[0-9]{6}" inputmode="numeric" minlength="6" maxlength="6" placeholder="••••••" required autocomplete="one-time-code"></label><p class="ride-code-feedback" role="alert" aria-live="assertive"></p><button class="button primary">Verify & start</button></form>`;
  if(!options.hideCancellation&&role==='picker'&&['accepted','arrived'].includes(r.status))html+=`<form class="ride-action" data-id="${id}" data-action="captain_cancel">${cancellationFields(role)}<button class="button secondary">Cancel and reassign</button></form>`;
  if(role==='picker'&&r.status==='in_progress'){
    html+=`<form class="ride-action" data-id="${id}" data-action="finish"><button class="button primary" type="submit">Complete ride</button><p class="ride-code-feedback" role="alert"></p></form>`;
    html+=`<form class="ride-action" data-id="${id}" data-action="request_drop_completion">
      <button class="button secondary">${r.drop_confirmation_id?'Send confirmation again':'Ask customer to confirm drop'}</button>
      ${r.drop_confirmation_id?'<small>Waiting for Customer to confirm.</small>':''}
    </form>`;
  }
  if(role==='picker'&&r.status==='completed'&&!rideFullyPaid(r)&&r.online_payment_pending)html+='<p class="ride-payment-summary">Waiting for the customer’s Razorpay payment</p>';
  if(role==='picker'&&r.status==='completed'&&!rideFullyPaid(r)&&!r.online_payment_pending)html+=`<form class="ride-action ride-payment-form" data-id="${id}" data-action="collect_payment">
    <div class="ride-payment-amount"><span>${prepaidRide(r)?'Collect additional fare only':'Collect fare'}</span><strong>${paise(rideCollectionPaise(r))}</strong></div>
    ${prepaidRide(r)?'<small>Original fare already paid · '+paise(Number(r.fare)*100)+'</small>':''}
    <fieldset class="ride-pay-options"><legend class="sr-only">Payment method</legend><label><input type="radio" name="paymentMethod" value="cash" required> Cash</label><label><input type="radio" name="paymentMethod" value="upi" required> UPI</label></fieldset>
    <button class="button primary" type="submit" disabled>Payment received</button><p class="ride-code-feedback" role="alert"></p>
  </form>`;
  if(role!=='picker'&&r.status==='scheduled')html+=`<form class="ride-action" data-id="${id}" data-action="cancel"><button class="button secondary" type="submit">Cancel scheduled ride</button><p class="form-error" role="alert"></p></form>`;
  if(!options.hideCancellation&&role!=='picker'&&['searching','offered','accepted','arrived'].includes(r.status))html+=`<form class="ride-action" data-id="${id}" data-action="cancel">${cancellationFields(role)}<p class="muted">${r.cancellation_preview_fee?`Estimated cancellation fee: ${rupee(r.cancellation_preview_fee)} (provisional, no online charge). Admin can review valid reasons.`:'Cancellation is free at this stage.'}</p><button class="button secondary">Cancel ride</button></form>`;
  if(role==='admin'&&r.status==='cancelled'&&r.cancellation_fee_status==='provisional')html+=`<form class="ride-action" data-id="${id}" data-action="waive"><p>Provisional fee: ${rupee(r.cancellation_fee)}</p><button class="button secondary">Waive cancellation fee</button></form>`;
  if(role==='customer'&&r.status==='completed'&&rideFullyPaid(r)&&!r.rated)html+=`<form class="ride-action" data-id="${id}" data-action="rate"><label>Captain rating<select name="rating">${[5,4,3,2,1].map(x=>`<option value="${x}">${x} stars</option>`).join('')}</select></label>${ratingOptions('customer')}<label>Comment<input name="comment" maxlength="400"></label><button class="button secondary">Submit rating</button></form>`;
  return html;
}
function rideSupport(r,role){
  const id=clean(r.id);
  const customerCancel=role==='customer'&&['accepted','arrived'].includes(r.status);
  const captainCancel=role==='picker'&&['accepted','arrived'].includes(r.status);
  const cancellation=customerCancel||captainCancel
    ?`<form class="ride-action" data-id="${id}" data-action="${captainCancel?'captain_cancel':'cancel'}">${cancellationFields(role)}<p class="muted">${customerCancel&&r.cancellation_preview_fee?'Estimated cancellation fee '+rupee(r.cancellation_preview_fee):''}</p><button class="button secondary">${captainCancel?'Cancel and reassign':'Cancel ride'}</button></form>`:'';

  const full=role==='admin';
  const tripHelp=['accepted','arrived','in_progress'].includes(r.status)?`<h4>Safety and trip sharing</h4><div class="mr-trip-help-actions">
    <a class="button secondary" href="tel:112">Call police · 112</a>
    <a class="button secondary" href="tel:108">Call ambulance · 108</a>
    ${role==='customer'?'<button type="button" class="button secondary" data-trusted="'+id+'">Trusted contact · SMS</button>':''}
    <button type="button" class="button secondary" data-trip-share="${id}">Share live trip</button>
    <button type="button" class="button secondary" data-trip-sos="${id}">Alert MoveRoute</button>
  </div>`:'';
  return `<details class="ride-detail" data-ride-id="${clean(r.id)}"><summary>${full?'Trip details &amp; Help':'Trip help &amp; safety'}</summary>${full?'<div class="ride-detail-content"></div>':''}${tripHelp}<h4>Report an issue to MoveRoute</h4><form class="ride-action" data-id="${clean(r.id)}" data-action="message"><label>Help topic<select name="category" required>${['Wrong pickup','Payment issue','Lost item','Trip dispute','Other'].map(topic=>`<option>${topic}</option>`).join('')}</select></label><label>What happened?<textarea name="message" rows="2" maxlength="1000" required></textarea></label><button class="button secondary">Send help request</button></form>${cancellation}</details>`;
}
function rideAddresses(r){
  return `<dl class="ride-addresses">
    <div><dt>From</dt><dd>${clean(r.pickup_address)}${r.pickup_landmark?`<br><small>${clean(r.pickup_landmark)}</small>`:''}</dd></div>
    <div><dt>To</dt><dd>${clean(r.drop_address)}</dd></div>
  </dl>`;
}
function captainOfferSummary(r){
  return `<dl class="ride-offer-summary">
    <div><dt>You → Pickup</dt><dd data-captain-pickup="${clean(r.id)}" role="status">Calculating…</dd></div>
    <div><dt>Pickup → Drop</dt><dd>${clean(r.distance_km)} km</dd></div>
  </dl>`;
}
function captainProfileCard(r,inPickup){
  const completed=Number(r.captain_completed_rides)||0,cancelled=Number(r.captain_reassignments)||0;
  const joined=r.captain_joined_at?new Intl.DateTimeFormat('en-IN',{month:'short',year:'numeric',timeZone:'Asia/Kolkata'}).format(new Date(r.captain_joined_at)):'';
  const badge=completed>=5&&cancelled===0?'No Captain cancellations in 30 days':cancelled===1?'1 Captain cancellation in 30 days':'';
  return `<div class="ride-captain-ticket"><div class="ride-captain-identity">
    <span class="ride-captain-avatar" aria-hidden="true">${clean((r.captain_name||'C').charAt(0))}
      ${r.captain_has_photo?`<img src="/api/ride-captain-photo?id=${clean(r.id)}" alt="" loading="lazy">`:''}</span>
    <div><strong>${clean(r.captain_name||'Captain')}</strong><small>${clean(r.captain_vehicle_no||labels[r.vehicle_type]||'')}</small>
      <small>${r.captain_rating?'★ '+clean(r.captain_rating):'New Captain'}</small>
      ${r.captain_phone?`<a class="mr-call" href="tel:${String(r.captain_phone).replace(/[^+0-9]/g,'')}">Call Captain</a>`:''}
      ${joined?`<small>Joined ${clean(joined)} · ${completed} completed rides</small>`:''}
      ${badge?`<span class="ride-captain-badge">${badge}</span>`:`<small>${cancelled} Captain cancellations in 30 days</small>`}
    </div></div>
    ${inPickup?`<div class="ride-otp-ticket"><small>Pickup OTP</small><strong class="mr-otp">${Array.from(r.pickup_code||'',n=>'<b>'+clean(n)+'</b>').join('')}</strong></div>`:''}</div>`;
}
function pickupWaiting(r,compact=false){
  if(!r.pickup_arrived_at)return '';
  return `<div class="ride-wait-timer${compact?' ride-wait-clock-compact':''}" data-pickup-wait="${clean(r.pickup_arrived_at)}">
    ${compact?'':'<span>Pickup waiting</span>'}<strong data-wait-value>—</strong>
    ${compact?'':`<small>${paise(pickupWaitRatePaise(r.vehicle_type))}/min after 3 min (full minutes)</small>`}</div>`;
}
function rideCard(r,role){
  const attributes=`data-ride-card-id="${clean(r.id)}" data-ride-status="${clean(r.status)}"`;
  if(role==='customer'&&r.status==='awaiting_payment')return `<article class="card ride-card" ${attributes}>
    <h3>Earlier booking · ${rideMoney(r.fare)}</h3>
    ${rideAddresses(r)}
    ${r.online_payment_pending?`<p>Resolve the earlier payment or cancel the booking.</p>
      <button type="button" class="button primary" data-ride-prepaid="${clean(r.id)}">Check earlier payment</button>`
      :'<p>Cancel this unpaid booking to book a cash ride.</p>'}
    <button type="button" class="button secondary" data-close-prepaid="${clean(r.id)}">Cancel booking</button>
  </article>`;
  if(role==='picker'&&r.status==='offered')return `<dialog class="ride-offer-sheet" ${attributes} aria-labelledby="captain-offer-title">
    <section class="ride-card ride-offer-card">
      <div class="ride-offer-heading"><div><h3 id="captain-offer-title">New ${clean(bookingLabels[r.vehicle_type]||'ride')} request</h3><strong>${paise(captainTripEarningsPaise(r))}</strong><span> Estimated earnings</span>
      <small>${prepaidRide(r)?'Customer prepaid · '+paise(Number(r.fare)*100):'Customer fare · '+paise(totalRidePaise(r))}</small></div>
        <span class="ride-offer-clock" data-offer-expiry="${clean(r.offer_expires_at)}" aria-label="Time left to accept"></span></div>
      ${captainOfferSummary(r)}
      ${rideAddresses(r)}
      ${rideActions(r,role)}
      <p class="form-error" data-offer-message role="alert"></p>
    </section>
  </dialog>`;
  const inPickup=['accepted','arrived'].includes(r.status);
  const traveling=r.status==='in_progress';
  const customer=role==='customer';
  const captain=role==='picker';
  const participant=customer||captain;
  if(captain&&r.status==='arrived')return `<article class="ride-card ride-stage-card ride-map-stage ride-pickup-stage" ${attributes}>
    ${liveCaptainMap(clean(r.id),true,r.vehicle_type)}
    <div class="ride-arrived-help">${rideSupport(r,role)}</div>
    <section class="ride-stage-sheet ride-pickup-sheet">
      <div class="ride-pickup-head"><strong>${paise(captainTripEarningsPaise(r))}</strong>${pickupWaiting(r,true)}</div>
      <small class="ride-pickup-rate">${paise(pickupWaitRatePaise(r.vehicle_type))}/min after 3 min (full minutes)</small>
      <div class="ride-stage-actions">${rideActions(r,role,{hideCancellation:true})}</div>
    </section>
  </article>`;
  if(participant){
    const hasRoute=inPickup||traveling;
    const awaitingMatch=['searching','offered'].includes(r.status);
    const heading=awaitingMatch?'Finding your Captain':rideStage(r,role);
    return `<article class="ride-card ride-stage-card ${hasRoute?'ride-map-stage':customer&&awaitingMatch?'ride-search-stage':''}" ${attributes}>
      ${hasRoute?liveCaptainMap(clean(r.id),captain,r.vehicle_type):customer&&awaitingMatch?
        `<div class="ride-search-map" data-ride-search-map="${clean(r.id)}"><div data-search-map-canvas aria-label="Pickup search area"></div><span data-search-radius></span></div>`:''}
      <section class="ride-stage-sheet">
        <div class="ride-stage-head"><h3>${clean(heading)}</h3>${hasRoute||awaitingMatch?`<strong>${paise(captain?captainTripEarningsPaise(r):totalRidePaise(r))}</strong>`:''}</div>
        ${customer&&awaitingMatch?'<div class="ride-search-progress" data-search-progress role="progressbar" aria-label="Captain requests without acceptance" aria-valuemin="0" aria-valuemax="1" aria-valuenow="0"><span data-search-progress-count>0 / 0</span></div>':''}
        ${customer&&hasRoute?`<div class="ride-live-eta" data-ride-eta="${clean(r.id)}" role="status">${r.status==='arrived'?'Meet your Captain at pickup':'Getting your ETA…'}</div>`:''}
        ${customer&&hasRoute?captainProfileCard(r,inPickup):''}
        ${captain&&hasRoute?`<small>Estimated earnings · ${prepaidRide(r)?'Customer has prepaid '+paise(Number(r.fare)*100):'Customer pays at drop'}</small>`:''}
        ${r.status==='arrived'?pickupWaiting(r):''}
        ${traveling&&Number(r.wait_fee_paise)>0?`<small>Pickup waiting charge · ${paise(r.wait_fee_paise)}</small>`:''}
        ${traveling?`<div class="ride-drop-edit"><small>Drop-off</small><div><strong>${clean(r.drop_address)}</strong></div>
          ${customer?`<button class="button secondary" data-edit-ride-drop="${clean(r.id)}" type="button">Change drop</button>`:''}</div>`:''}
        ${captain&&(hasRoute||r.status==='completed')?`<div class="ride-stage-stop"><small>Customer</small><strong>${clean(r.customer_name)}</strong></div>`:''}
        ${inPickup?`<div class="ride-stage-stop"><small>Pickup</small><strong>${clean(r.pickup_address)}</strong></div>`:''}
        ${captain&&r.status==='accepted'&&r.pickup_landmark?`<small>${clean(r.pickup_landmark)}</small>`:''}
        ${(!hasRoute&&r.status!=='completed')?rideAddresses(r):''}
        ${r.status==='scheduled'?'<p>Pickup '+clean(showRideDate(r.scheduled_at))+'</p>':''}
        ${captain&&r.status==='completed'?`<p class="ride-payment-summary">Fare ${paise(totalRidePaise(r))} · Platform fee ${rideMoney(r.commission)} · Earnings ${paise(captainTripEarningsPaise(r))}</p>`:''}
        <div class="ride-stage-actions">
          ${captain&&(r.status==='accepted'||traveling)?captainNavigate(r):''}
          ${rideActions(r,role,{hideCancellation:inPickup})}
        </div>
        ${rideSupport(r,role)}
      </section>
    </article>`;
  }
  return `<article class="card ride-card" ${attributes}>
    <div class="section-title"><h3>${clean(labels[r.vehicle_type])} · ${clean(r.id)}</h3><span class="badge">${clean(statuses[r.status])}</span></div>
    ${rideAddresses(r)}
    <div class="parcel-meta"><span>Estimated fare ${rideMoney(r.fare)}</span><span>Distance ${clean(r.distance_km)} km</span>${r.scheduled_at?`<span>Pickup ${clean(new Date(r.scheduled_at).toLocaleString('en-IN'))}</span>`:''}</div>
    ${r.status==='cancelled'?`<p>Cancellation fee: ${rupee(r.cancellation_fee||0)} ${r.cancellation_fee_status==='provisional'?'(provisional, not charged)':r.cancellation_fee_status==='waived'?'(waived)':'(free)'}</p>`:''}
    <p>Passenger: ${clean(r.customer_name)} · ${clean(r.customer_phone)}</p>
    ${r.status==='completed'?`<p class="ride-payment-summary">${rideFullyPaid(r)?'Paid · '+({upi:'Direct UPI',razorpay:'Online UPI',wallet:'Wallet',cash:'Cash'}[r.payment_method]||'Paid'):'Payment pending'} · ${paise(totalRidePaise(r))}</p>`:''}
    ${rideActions(r,role)}
    ${!r.prepaid_refund_pending&&!['awaiting_payment','accepted','arrived','in_progress'].includes(r.status)?`<button type="button" class="button secondary" data-delete-ride="${clean(r.id)}">Remove test ride</button>`:''}
    ${r.prepaid_refund_pending?`<p>Razorpay refund required · ${rideMoney(Number(r.fare)-Number(r.refunded_paise)/100)} · Payment ID ${clean(r.prepaid_payment_id)}</p>`:''}
    ${rideSupport(r,'admin')}
  </article>`;
}
function adminSettings(s){
  const fields=[['bike_base','Bike base fare'],['bike_per_km','Bike extra km'],['bike_minimum','Bike minimum fare'],['auto_base','Auto base fare'],['auto_per_km','Auto extra km'],['auto_minimum','Auto minimum fare'],['cab_base','Cab base fare'],['cab_per_km','Cab extra km'],['cab_minimum','Cab minimum fare'],['included_km','Included kilometres'],['commission_pct','Platform commission % (max 20)'],['max_search_km','Parcel search radius (km)'],['offer_seconds','Captain response timeout (seconds)'],['cancel_free_grace_seconds','Free cancellation after accept (seconds)'],['cancel_percent','Cancellation % (max 10)'],['cancel_fee_cap','Cancellation fee cap (max Rs 100)']];
  return `<section class="card"><h3>Ride pricing & auto-assignment</h3>
    <form class="ride-settings-form ride-form">${fields.map(([name,label])=>`<label>${label}<input type="number" name="${name}" min="0" max="${name==='commission_pct'?20:name==='cancel_percent'?10:name==='cancel_fee_cap'?100:10000}" step="1" value="${s[name]}" required></label>`).join('')}
    <small>Cancellation fee is provisional, capped at ₹100; no automatic payment.</small>
    
    <button class="button primary">Save ride settings</button></form></section>`;
}
/* MR_COMPACT_CAPTAIN_2026 */
export function mountRides(root,role,{userId='',readSavedPlace=()=>'',openSavedPlaces=()=>{},onRideFocus=()=>{}}={}){
  let focusId=null;
  function updateFocus(ride){
    const next=ride?.id||null;
    if(next===focusId)return;
    focusId=next;
    onRideFocus(Boolean(next));
  }
  let lastDispatch=0,data=null,pollTimer=null,busy=false,bookingPending=false,actionPending=false;
  let rebookId=null,customerDraft=null,receiptRideId=null,activeCustomerRideId=null,showHistory=false;
  let lastRenderedHTML=null;
  const actionErrors=new Map();
  const failedPayments=new Set();
  let lastOfferSoundAt=0;
  const buzzer=role==='picker'?makeRideBuzzer():null;
  if(role==='picker')window.addEventListener('moveroute:captain-online-tap',()=>{void buzzer.arm();});
  if(role==='picker')root.addEventListener('pointerdown',()=>{if(!buzzer?.isArmed())void buzzer?.arm();},{once:true});
  const alertedOffers=new Set();
  let adminTab='requests';
  let adminPriceRefreshRequested=false;
  root.innerHTML='<section class="ride-workspace"><div class="section-title"><h2>Rides</h2><button class="button secondary ride-refresh" type="button">Refresh</button></div><div class="ride-message" role="status"></div><div class="ride-content"></div></section>';
  const view=root.querySelector('.ride-content'),notice=root.querySelector('.ride-message');
  if(role==='admin')adminTools(root);
  if(role==='customer'&&userId)trustedContact(root,userId);
  view.innerHTML='<div class="mr-loading" role="status" aria-label="Loading rides"></div>';
  const ridePayment=role==='picker'?mountCaptainRidePayment(root,view):null;
  const idleMap=role==='picker'?mountCaptainIdleMap(root):null;
  const showCaptainPosition=({detail})=>idleMap?.location(detail.lat,detail.lng);
  if(idleMap)window.addEventListener('moveroute:captain-position',showCaptainPosition);
  const liveMap=role==='admin'?null:mountLiveCaptainMaps(root);
  const tripDialogs=role==='customer'?mountActiveTripDialogs(root,()=>refresh()):null;
  function syncTripOverlays(){
    for(const img of view.querySelectorAll('.ride-captain-avatar img')){
      if(img.complete&&!img.naturalWidth)img.hidden=true;
      img.addEventListener('error',()=>{img.hidden=true;},{once:true});
    }
  }
  let waitingClock=null;
  let refreshBookingPrice=null;
  const pricingNow=()=>waitingClock?waitingClock.time+performance.now()-waitingClock.observed:Date.now();
  function paintWaiting(){
    const now=waitingClock?waitingClock.time+performance.now()-waitingClock.observed:Date.now();
    for(const timer of view.querySelectorAll('[data-pickup-wait]')){
      const clock=pickupWaitClock(timer.dataset.pickupWait,now);
      const value=timer.querySelector('[data-wait-value]');
      if(value.textContent!==clock.text)value.textContent=clock.text;
      timer.classList.toggle('is-overtime',clock.overtime);
      timer.setAttribute('aria-label',clock.overtime?'Paid waiting elapsed':'Free waiting remaining');
    }
  }
  // Keep the original pickup form in a small fixed panel at the visible top
  // while typing. Android WebViews can overlay the IME without resizing the
  // layout viewport, so scrolling to the old position is not sufficient.
  let otpFrame=0,otpDelay=0,otpBlurDelay=0,otpKeyboardClose=0,otpPointer=null;
  let otpInput=null,otpScroll=0,otpInitialHeight=0,otpSawKeyboard=false;
  const otpApp=role==='picker'?root.closest('.captain-app'):null;
  const otpSelector='.ride-pickup-stage .ride-otp-field';
  const otpHeight=()=>Math.max(0,window.visualViewport?.height||window.innerHeight||document.documentElement.clientHeight);
  const otpEditing=()=>Boolean(otpInput?.isConnected&&otpApp?.classList.contains('mr-otp-editing'));
  function clearOtpViewport(restoreScroll=false){
    const old=otpInput;
    cancelAnimationFrame(otpFrame);clearTimeout(otpDelay);clearTimeout(otpBlurDelay);clearTimeout(otpKeyboardClose);
    otpInput=null;otpPointer=null;otpSawKeyboard=false;otpInitialHeight=0;
    otpApp?.classList.remove('mr-otp-editing');
    otpApp?.style.removeProperty('--mr-otp-vv-top');
    otpApp?.style.removeProperty('--mr-otp-vv-height');
    if(restoreScroll&&old?.isConnected&&!root.hidden)window.scrollTo({top:otpScroll,behavior:'instant'});
  }
  function adjustOtpViewport(){
    cancelAnimationFrame(otpFrame);
    otpFrame=requestAnimationFrame(()=>{
      if(!otpEditing())return;
      const vv=window.visualViewport;
      const height=otpHeight();
      const top=Math.max(0,Number(vv?.offsetTop)||0);
      otpApp.style.setProperty('--mr-otp-vv-top',top+'px');
      if(height>0)otpApp.style.setProperty('--mr-otp-vv-height',height+'px');
      // On devices that report the IME geometry, dismiss the temporary
      // panel when the keyboard closes. The fixed top is also safe without
      // a reported resize: the OTP is no longer below the map.
      if(otpInitialHeight-height>100)otpSawKeyboard=true;
      clearTimeout(otpKeyboardClose);
      if(otpSawKeyboard&&height>=otpInitialHeight-40&&otpPointer===null&&!actionPending){
        // IME animations and wrong-code refocus can briefly report full height.
        // Wait until the resized viewport is stable before restoring the map.
        otpKeyboardClose=setTimeout(()=>{
          if(otpEditing()&&otpHeight()>=otpInitialHeight-40&&otpPointer===null&&!actionPending){
            otpInput.blur();
            clearOtpViewport(true);
          }
        },250);
      }
      // On an unusually short visible viewport, keep the input in view
      // within the dock, never scroll the whole map or move the focused node.
      const sheet=otpInput.closest('.ride-pickup-sheet');
      const rect=otpInput.getBoundingClientRect(),bounds=sheet?.getBoundingClientRect();
      if(sheet&&bounds){
        if(rect.bottom>bounds.bottom-8)sheet.scrollTop+=rect.bottom-bounds.bottom+8;
        else if(rect.top<bounds.top+8)sheet.scrollTop-=bounds.top+8-rect.top;
      }
    });
  }
  function onOtpFocus(event){
    if(!otpApp||!event.target.matches(otpSelector))return;
    clearTimeout(otpBlurDelay);clearTimeout(otpKeyboardClose);
    if(!otpEditing()){
      otpInput=event.target;otpScroll=window.scrollY;otpInitialHeight=otpHeight();otpSawKeyboard=false;
      otpApp.classList.add('mr-otp-editing');
    }else{
      // Refocus after an invalid OTP must not be mistaken for IME dismissal.
      otpInitialHeight=Math.max(otpInitialHeight,otpHeight());otpSawKeyboard=false;
    }
    adjustOtpViewport();
    clearTimeout(otpDelay);
    otpDelay=setTimeout(adjustOtpViewport,350);
  }
  function scheduleOtpClose(){
    clearTimeout(otpBlurDelay);
    otpBlurDelay=setTimeout(()=>{
      if(!otpEditing())return;
      // A swipe or submit can blur the field before the gesture completes.
      if(otpPointer!==null||actionPending){scheduleOtpClose();return;}
      if(document.activeElement!==otpInput)clearOtpViewport(true);
    },350);
  }
  function onOtpBlur(event){
    if(event.target===otpInput)scheduleOtpClose();
  }
  function onOtpPointerDown(event){
    if(!otpEditing())return;
    if(event.target.closest('.ride-pickup-sheet')===otpInput.closest('.ride-pickup-sheet')){
      if(event.target.closest('form.ride-action[data-action="start"] button'))otpPointer=event.pointerId;
      return;
    }
    // A tap outside also closes the entry panel on WebViews which do not
    // expose a keyboard-close resize event.
    otpInput.blur();
    clearOtpViewport(true);
  }
  function onOtpPointerEnd(event){
    if(event.pointerId!==otpPointer)return;
    otpPointer=null;
    scheduleOtpClose();
    if(otpEditing())adjustOtpViewport();
  }
  if(otpApp){
    root.addEventListener('focusin',onOtpFocus);
    root.addEventListener('focusout',onOtpBlur);
    document.addEventListener('pointerdown',onOtpPointerDown,true);
    window.addEventListener('pointerup',onOtpPointerEnd,true);
    window.addEventListener('pointercancel',onOtpPointerEnd,true);
    window.addEventListener('resize',adjustOtpViewport);
    window.visualViewport?.addEventListener('resize',adjustOtpViewport);
    window.visualViewport?.addEventListener('scroll',adjustOtpViewport);
  }
  const waitTimer=role==='admin'?null:setInterval(paintWaiting,1000);
  let confirmationPollBusy=false;
  const confirmationPoll=role==='customer'?setInterval(async()=>{
    if(document.hidden||!focusId||confirmationPollBusy||!root.isConnected)return;
    confirmationPollBusy=true;
    try{const {ride}=await api('/api/ride-focus');tripDialogs.sync(ride);}
    catch{}finally{confirmationPollBusy=false;}
  },1800):null;
  let etaRequest=null;
  function etaText(stage,estimate){
    const target=stage==='accepted'?'pickup':'drop';
    return (target==='pickup'?'Captain arriving in ':'Reaching destination in ')+estimate.etaMinutes+(estimate.etaMinutes===1?' min':' mins')+(Number.isFinite(estimate.distanceKm)?' · '+estimate.distanceKm+' km':'');
  }
  function mapEta(ride){
    const map=view.querySelector('[data-live-captain]');
    if(!map||map.dataset.liveCaptain!==ride.id||!map.dataset.routeEta)return null;
    try{
      const estimate=JSON.parse(map.dataset.routeEta),leg=ride.status==='accepted'?'pickup':'drop';
      const lat=ride[leg==='pickup'?'pickup_lat':'drop_lat'],lng=ride[leg==='pickup'?'pickup_lng':'drop_lng'];
      if(estimate.leg!==leg||Date.now()-estimate.time>65_000||!Number.isFinite(estimate.time)||
        (lat!=null&&lng!=null&&(Number(lat)!==estimate.target?.lat||Number(lng)!==estimate.target?.lng))||
        !Number.isFinite(estimate.etaMinutes)||!Number.isFinite(estimate.distanceKm))return null;
      return estimate;
    }catch{return null;}
  }
  function showLiveEta(){
    const output=view.querySelector('[data-ride-eta]');
    const ride=data?.rides?.find(item=>item.id===output?.dataset.rideEta);
    if(!ride||!['accepted','in_progress'].includes(ride.status)){
      etaRequest?.controller?.abort();
      etaRequest=null;
      return;
    }
    const key=JSON.stringify([ride.id,ride.status,ride.captain_id,ride.drop_lat,ride.drop_lng,ride.drop_address]);
    if(key!==etaRequest?.key){
      etaRequest?.controller?.abort();
      etaRequest={key,startedAt:0,text:'Getting your ETA…'};
    }
    const state=etaRequest;
    const live=mapEta(ride);
    if(live){
      state.controller?.abort();
      state.startedAt=0;
      state.text=etaText(ride.status,live);
      if(output.textContent!==state.text)output.textContent=state.text;
      return;
    }
    if(output.textContent!==state.text)output.textContent=state.text;
    if(state.controller||Date.now()-state.startedAt<20_000)return;
    const controller=new AbortController();
    state.controller=controller;
    state.startedAt=Date.now();
    const params=new URLSearchParams({etaRideId:ride.id});
    fetch('/api/ride-road-estimate?'+params,{signal:controller.signal,cache:'no-store'})
      .then(async response=>{
        if(!response.ok)throw Error('ETA unavailable');
        const estimate=await response.json();
        if(controller.signal.aborted||etaRequest!==state||estimate.stage!==ride.status)return;
        if(Number.isFinite(estimate.etaMinutes)){
          state.text=etaText(ride.status,estimate);
        }else{
          state.text=estimate.reason==='location_pending'?'ETA will update when Captain’s location connects'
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

  if(role==='customer')root.addEventListener('moveroute:route-eta',showLiveEta);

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
          state.text=Number.isFinite(estimate.distanceKm)?estimate.distanceKm+' km'+(Number.isFinite(estimate.etaMinutes)?' · '+estimate.etaMinutes+' min':'')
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
  root.addEventListener('change',e=>{
    if(e.target?.matches('#ride-book-form select[name="pickupMode"]')){
      const form=e.target.form,shown=e.target.value==='later';
      const label=form.querySelector('.ride-schedule-label');
      if(label)label.hidden=!shown;
      const input=form.elements.scheduledAt;
      if(input){input.required=shown;if(!shown)input.value='';}
      return;
    }
  });
  // The delegated submit listener receives the workspace as currentTarget, not the form.
  // Always read FormData from event.target (the submitted HTMLFormElement).
  async function submitForm(event,callback){
    event.preventDefault();
    const form=event.target;
    if(!(form instanceof HTMLFormElement))return;
    const button=event.submitter||form.querySelector('[type="submit"]');
    if(button?.disabled)return;
    const alert=form.querySelector('[role="alert"]')||form.closest('.ride-offer-sheet')?.querySelector('[data-offer-message]')||notice;
    if(alert)alert.textContent='';
    if(button)button.disabled=true;
    try{await callback(Object.fromEntries(new FormData(form)),form);}
    catch(error){
      const message=error?.message||'Could not complete this action. Please try again.';
      if(alert)alert.textContent=message;
      if(alert!==notice&&form.dataset.action!=='start')notice.textContent=message;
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
    if((role==='customer'&&bookingPending)||actionPending)return;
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
    if(otpEditing()||((role==='picker'||role==='customer')&&view.contains(document.activeElement)&&document.activeElement?.matches('.ride-action input, .ride-action select, .ride-action textarea')))return;
    const incoming=await api('/api/ride-list');
    if(notice.dataset.network==='1'){notice.textContent='';delete notice.dataset.network;}
    const focus=rideNavigationFocus(role,incoming.rides||[]);
    if(!(role==='customer'&&bookingPending))updateFocus(focus);
    if(role==='customer')tripDialogs?.sync(focus);
    if(root.hidden&&!focus)return;
    if(role==='customer'&&bookingPending)return;
    if(otpEditing()||((role==='picker'||role==='customer')&&view.contains(document.activeElement)&&document.activeElement?.matches('.ride-action input, .ride-action select, .ride-action textarea')))return;
    const walletChanged=incoming.legacyWalletBalancePaise!==data?.legacyWalletBalancePaise;
    data=incoming;
    if(Number.isFinite(incoming.serverNow))waitingClock={time:incoming.serverNow,observed:performance.now()};
    const rides=(data.rides||[]).filter(ride=>role!=='picker'||ride.status!=='offered'||Date.parse(ride.offer_expires_at)>Date.now());
    if(role==='picker') {
      const current=rides.find(r=>['offered','accepted','arrived','in_progress'].includes(r.status));
      idleMap?.update(!current||current.status==='offered');

    }
    const count=rides.filter(r=>activeStatuses.has(r.status)||(r.status==='completed'&&!rideFullyPaid(r))).length;
    let html='';
    if(!data.enabled)html+='<p class="ride-disabled-note">Ride booking is currently unavailable.</p>';
    let receipt=null;
    if(role==='customer'){
      const active=rides.find(r=>activeStatuses.has(r.status)||(r.status==='completed'&&!rideFullyPaid(r)));
      if(active)activeCustomerRideId=active.id;
      if(!active&&activeCustomerRideId){
        const finished=completedRides(rides).find(r=>r.id===activeCustomerRideId);
        if(finished)receiptRideId=finished.id;
        activeCustomerRideId=null;
      }
      receipt=active?.status==='completed'?active:!active?pastRides(rides).find(r=>r.id===receiptRideId):null;
      if(receipt)html+=rideCompletion(receipt,failedPayments.has(receipt.id));
      else if(showHistory&&!active)html+=`<section class="ride-card ride-completion"><div class="ride-stage-head"><button type="button" class="ride-stage-back" data-ride-done aria-label="Back to rides">‹</button><h3>Past rides</h3></div>${tripHistory(rides)||'<p>No past rides yet.</p>'}</section>`;
      else if(data.enabled&&!active){
        if(data.legacyWalletBalancePaise>0)html+=`<p role="status">Previous wallet balance ${paise(data.legacyWalletBalancePaise)}. Contact MoveRoute support for help with this balance.</p>`;
        html+=customerForm(rides,readSavedPlace);
      }

    }
    if(role==='picker'){
      if(count===0)html+=`<p class="ride-waiting" role="status">${data.captainOnline?'Waiting for ride requests':'You’re offline'}</p>`;
      const offers=rides.filter(r=>r.status==='offered'&&Date.parse(r.offer_expires_at)>pricingNow());
      if(!offers.length)buzzer.stop();
      for(const item of offers){
        if(!alertedOffers.has(item.id)){
          alertedOffers.add(item.id);
          buzzer.ring();lastOfferSoundAt=Date.now();
        }
      }
      // Limit retained offer IDs so an always-open page does not grow indefinitely.
      if(alertedOffers.size>80){const old=[...alertedOffers].slice(0,alertedOffers.size-40);old.forEach(id=>alertedOffers.delete(id));}
      if(offers.length&&Date.now()-lastOfferSoundAt>12000&&buzzer.isArmed()){
        buzzer.ring();lastOfferSoundAt=Date.now();
      }
    }
    if(role==='admin'){
      html+=`<div class="parcel-admin-meta"><div class="card"><strong>${rides.length}</strong><small>Total ride bookings</small></div><div class="card"><strong>${count}</strong><small>Active requests</small></div><div class="card"><strong>${data.onlineCaptains}</strong><small>Captains online</small></div><div class="card"><strong>${rideMoney(rides.filter(r=>r.status==='completed').reduce((t,r)=>t+Number(r.commission),0))}</strong><small>Recorded commission</small></div></div>`;
      html+=`<button class="button secondary ride-report-csv" type="button">Download 90-day report</button>`;
      html+=`<nav class="ride-admin-tabs"><button type="button" class="button ${adminTab==='requests'?'primary':'secondary'}" data-ride-tab="requests">Ride Requests</button><button type="button" class="button ${adminTab==='pricing'?'primary':'secondary'}" data-ride-tab="pricing">Pricing & Dispatch</button></nav>`;
      if(adminTab==='pricing')html+=adminSettings(data.settings);
    }
    const shownRides=role==='admin'?rides:rides.filter(r=>activeStatuses.has(r.status)||(role==='picker'&&r.status==='completed'&&!rideFullyPaid(r))||(role==='customer'&&r.status==='completed'&&!rideFullyPaid(r)));
    if(!receipt&&(role!=='admin'||adminTab==='requests')&&(role==='admin'||shownRides.length))html+=`<h3 class="${role==='admin'?'':'sr-only'}">${role==='picker'?'Rides':role==='customer'?'My ride':'Ride requests'}</h3><div class="ride-cards">${shownRides.map(r=>rideCard(r,role)).join('')||'<p class="empty">No active rides</p>'}</div>`;
    if(!walletChanged&&role==='customer'&&!receipt&&!showHistory&&count===0&&data.enabled&&view.querySelector('#ride-book-form')){refreshBookingPrice?.();return;} // MR_STABLE_CUSTOMER_FORM
    if(html===lastRenderedHTML){
      ridePayment?.sync();
      syncTripOverlays();
      paintWaiting();
      showOfferSheet();
      if(role==='customer'){showLiveEta();searchingTools(view,rides.find(r=>['searching','offered'].includes(r.status)));}
      if(role==='picker')showCaptainPickupDistances();
      return;
    }
    lastRenderedHTML=html;
    const previousSearchMap=view.querySelector('[data-ride-search-map]');
    const previousMaps=new Map([...view.querySelectorAll('[data-live-captain]')].map(map=>[map.dataset.liveCaptain,map]));
    const previousCard=view.querySelector('[data-ride-card-id]');
    const previousStage=previousCard?.dataset.rideStatus;
    const previousRideId=previousCard?.dataset.rideCardId;
    const previousScroll=window.scrollY;
    view.innerHTML=html;
    if(role==='picker')enhanceActions(view);
    const nextSearchMap=view.querySelector('[data-ride-search-map]');
    if(nextSearchMap&&previousSearchMap?.dataset.rideSearchMap===nextSearchMap.dataset.rideSearchMap)nextSearchMap.replaceWith(previousSearchMap);
    if(role==='customer')searchingTools(view,rides.find(r=>['searching','offered'].includes(r.status)));
    ridePayment?.sync();
    for(const map of view.querySelectorAll('[data-live-captain]')){
      const previous=previousMaps.get(map.dataset.liveCaptain);
      if(previous)map.replaceWith(previous);
    }
    liveMap?.refresh();
    syncTripOverlays();
    paintWaiting();
    showOfferSheet();
    const stage=view.querySelector('.ride-stage-card');


    if(role==='customer')showLiveEta();
    if(role==='picker')showCaptainPickupDistances();
    for(const activeForm of view.querySelectorAll('.ride-action')){
      const message=actionErrors.get(`${activeForm.dataset.id}:${activeForm.dataset.action}`);
      if(message){
        const feedback=activeForm.querySelector('.ride-code-feedback')||activeForm.querySelector('[role="alert"]');
        if(feedback)feedback.textContent=message;
        else activeForm.insertAdjacentHTML('beforeend',`<p role="alert" class="ride-code-feedback">${clean(message)}</p>`);
      }
    }
    if(role!=='admin'&&!root.hidden){
      // Only a real stage/ride transition may reset the page; a live refresh
      // that updates the same ride must not pull the operator away from the controls.
      const currentCard=view.querySelector('[data-ride-card-id]');
      const sameRide=currentCard&&currentCard.dataset.rideCardId===previousRideId&&currentCard.dataset.rideStatus===previousStage;
      if(sameRide)window.scrollTo({top:previousScroll,behavior:'instant'});
      else if(stage||previousCard)window.scrollTo({top:0,behavior:'instant'});
    }
    const form=view.querySelector('#ride-book-form');
    if(form){
      mountRidePlaces(form);
      if(role==='customer'&&customerDraft){
        for(const [name,value] of Object.entries(customerDraft)){
          const field=form.elements.namedItem(name);
          if(!field)continue;
          if(field.type==='checkbox')field.checked=Boolean(value);
          else if(field instanceof RadioNodeList){
            const option=[...field].find(input=>input.value===value&&!input.disabled);
            if(option)option.checked=true;
          }else field.value=String(value??'');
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
          form.querySelector('[data-ride-from]').textContent=form.elements.pickup.value;
          form.querySelector('[data-ride-to]').textContent=form.elements.drop.value;
          form.querySelector('#ride-vehicle-title').focus();
        }else form.querySelector('[data-place-trigger="pickup"]').focus();
      }
      next.hidden=!ready();
      next.addEventListener('click',()=>showVehicleStep(true));
      form.querySelector('.ride-vehicle-back').addEventListener('click',()=>showVehicleStep(false));
      function repeatTrip(id){
        const ride=data.rides.find(trip=>trip.id===id&&inJaipur(trip.pickup_lat,trip.pickup_lng)&&inJaipur(trip.drop_lat,trip.drop_lng));
        if(!ride)return;
        form.elements.pickup.value=ride.pickup_address;
        form.elements.drop.value=ride.drop_address;
        form.elements.pickupLat.value=ride.pickup_lat;
        form.elements.pickupLng.value=ride.pickup_lng;
        form.elements.drop.dataset.placeLat=ride.drop_lat;
        form.elements.drop.dataset.placeLng=ride.drop_lng;
        form.elements.pickupLandmark.value=ride.pickup_landmark||'';
        form.elements.pickupMode.value='now';
        if(bookingLabels[ride.vehicle_type])form.elements.vehicleType.value=ride.vehicle_type;
        for(const name of ['pickup','drop'])form.elements[name].dispatchEvent(new Event('change',{bubbles:true}));
      }
      form.querySelector('.ride-recent')?.addEventListener('click',event=>repeatTrip(event.target.closest('[data-ride-recent]')?.dataset.rideRecent));
      for(const button of form.querySelectorAll('[data-ride-place]')){
        button.addEventListener('click',()=>{
          const address=readSavedPlace(button.dataset.ridePlace);
          if(!address){openSavedPlaces();return;}
          form.dispatchEvent(new CustomEvent('moveroute:search-place',{detail:{name:'drop',query:address}}));
        });
      }
      for(const name of ['pickup','drop']){
        form.elements[name].dispatchEvent(new Event('change'));
        form.elements[name].addEventListener('change',()=>{
          next.hidden=!ready();
          if(ready())showVehicleStep(true);
        });
      }
      const showPrice=()=>{
        const d=Number(form.elements.distance.value);
        const scheduled=form.elements.pickupMode.value==='later'&&form.elements.scheduledAt.value;
        const pricingTime=scheduled?new Date(scheduled+'+05:30'):pricingNow();
        const night=isNightRide(pricingTime);
        for(const fare of form.querySelectorAll('[data-ride-fare]')){
          const type=fare.dataset.rideFare;
          const amount=d>0&&d<=100?rideNightQuote(data.settings,type,d,pricingTime).fare:NaN;
          fare.textContent=Number.isFinite(amount)?rideMoney(amount):'—';
        }
        const type=form.elements.vehicleType.value;
        const fare=d>0&&d<=100&&bookingLabels[type]?rideNightQuote(data.settings,type,d,pricingTime).fare:null;
        const cap=fare===null?null:Math.min(fare,100,Math.max(0,Number(data.settings.cancel_fee_cap)),Math.round(fare*Math.min(10,Math.max(0,Number(data.settings.cancel_percent)))/100));
        const grace=Number(data.settings.cancel_free_grace_seconds);
        const policy=cap>0?'Free before acceptance'+(grace>0?' and for '+(grace%60===0?grace/60+' min':grace+' sec')+' after acceptance':'')+'; then up to '+rupee(cap):cap===0?'Free cancellation':'';
        form.dataset.quotedFare=fare===null?'':String(fare);
        form.querySelector('[data-ride-price]').textContent=fare===null?'':'Estimated fare '+rideMoney(fare)+(night?' · Night +35%':'')+' · '+policy;
        form.querySelector('.ride-book-button').textContent=(form.elements.pickupMode.value==='later'?'Schedule ride':'Book '+(bookingLabels[type]||'ride'))+(fare===null?'':' · '+rideMoney(fare));
      };
      refreshBookingPrice=showPrice;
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
      bookingTools(form);
      if(rebookId){repeatTrip(rebookId);rebookId=null;}
      form.dispatchEvent(new Event('input',{bubbles:false}));
    }
  };
  function showOfferSheet(){
    if(role!=='picker'||root.hidden||document.hidden)return;
    const sheet=view.querySelector('.ride-offer-sheet');
    if(!sheet)return;
    const clock=sheet.querySelector('[data-offer-expiry]');
    const seconds=Math.max(0,Math.ceil((Date.parse(clock.dataset.offerExpiry)-Date.now())/1000));
    if(!seconds){
      if(sheet.open)sheet.close();
      updateFocus(null);
      return;
    }
    const label=seconds+'s';
    if(clock.textContent!==label){
      clock.textContent=label;
      clock.setAttribute('aria-label',seconds+' seconds left to accept');
    }
    if(!sheet.open)sheet.showModal();
  }
  const offerTimer=role==='picker'?setInterval(showOfferSheet,500):null;
  root.addEventListener('cancel',event=>{
    if(event.target.matches('.ride-offer-sheet'))event.preventDefault();
  },true);
  const poll=async()=>{
    if(busy||actionPending||document.hidden||(root.hidden&&role==='admin')||!root.isConnected)return;
    if(role==='admin'&&adminTab==='pricing')return;
    busy=true;
    try{
      if(root.hidden){
        const {ride}=await api('/api/ride-focus');
        if(!ride)return;
        updateFocus(ride);
      }
      await refresh();
      if(!root.hidden&&data?.enabled&&Date.now()-lastDispatch>=7000&&
        (role==='picker'?data.captainOnline&&!data.rides.some(ride=>['accepted','arrived','in_progress','offered'].includes(ride.status)):
          data.rides.some(ride=>['searching','offered','scheduled'].includes(ride.status)))){
        lastDispatch=Date.now();void api('/api/ride-dispatch',{}).catch(()=>{});
      }
    }
    catch(error){notice.dataset.network='1';notice.textContent=error.message+' · Retrying…';}
    finally{busy=false;}
  };
  const stop=()=>{ridePayment?.destroy();clearOtpViewport();root.removeEventListener('focusin',onOtpFocus);root.removeEventListener('focusout',onOtpBlur);document.removeEventListener('pointerdown',onOtpPointerDown,true);window.removeEventListener('pointerup',onOtpPointerEnd,true);window.removeEventListener('pointercancel',onOtpPointerEnd,true);root.removeEventListener('moveroute:route-eta',showLiveEta);window.removeEventListener('resize',adjustOtpViewport);window.visualViewport?.removeEventListener('resize',adjustOtpViewport);window.visualViewport?.removeEventListener('scroll',adjustOtpViewport);clearInterval(waitTimer);clearInterval(confirmationPoll);tripDialogs?.destroy();clearInterval(offerTimer);if(pollTimer!==null)clearInterval(pollTimer);pollTimer=null;etaRequest?.controller?.abort();for(const state of pickupDistances.values())state.controller?.abort();window.removeEventListener('moveroute:captain-position',showCaptainPosition);liveMap?.stop();buzzer?.close();idleMap?.destroy();};
  const resume=()=>{if(!document.hidden){if(etaRequest)etaRequest.startedAt=0;void poll();}};
  if(role==='customer'||role==='picker'){
    document.addEventListener('visibilitychange',resume);
    window.addEventListener('online',resume);
    window.addEventListener('pagehide',event=>{
      if(event.persisted)return;
      document.removeEventListener('visibilitychange',resume);
      window.removeEventListener('online',resume);
    });
  }
  const wake=()=>void poll();
  window.addEventListener('moveroute:ride-offer',wake);
  window.addEventListener('pageshow',event=>{if(event.persisted)wake();});
  window.addEventListener('pagehide',event=>{
    if(event.persisted)return;
    window.removeEventListener('moveroute:ride-offer',wake);
    stop();
  });
  document.addEventListener('moveroute:native-back',event=>{
    if(!root.isConnected||root.hidden||event.defaultPrevented)return;
    if(otpEditing()){
      event.stopImmediatePropagation();event.preventDefault();
      if(!actionPending){otpInput.blur();clearOtpViewport(true);}
      return;
    }
    const dialog=view.querySelector('dialog[open]');
    const back=view.querySelector('.ride-vehicle-step:not([hidden]) .ride-vehicle-back,[data-ride-done]');
    if(dialog||back){
      event.stopImmediatePropagation();event.preventDefault();
      if(dialog){if(dialog.dispatchEvent(new Event('cancel',{cancelable:true})))dialog.close();}
      else back.click();
    }
  },true);
  pollTimer=setInterval(poll,5000);
  root.addEventListener('moveroute:saved-places',()=>{
    const form=view.querySelector('#ride-book-form');
    for(const button of form?.querySelectorAll('[data-ride-place]')||[]){
      const name=button.dataset.ridePlace;
      button.textContent=readSavedPlace(name)?name:'Add '+name;
    }
  });
  root.addEventListener('moveroute:trip-history',()=>{
    if(role!=='customer')return;
    showHistory=true;
    receiptRideId=null;
    void refresh().catch(error=>{notice.textContent=error.message;});
  });
  root.addEventListener('click',async e=>{
    const b=e.target.closest('button');if(!b)return;
    if(b.dataset.rebook&&role==='customer'){
      rebookId=b.dataset.rebook;showHistory=false;receiptRideId=null;customerDraft=null;
      await refresh().catch(error=>{notice.textContent=error.message;});return;
    }
    if(b.dataset.deleteRide){
      const id=b.dataset.deleteRide;
      const confirmId=window.prompt('Remove this test ride from the app? Type the ride ID to confirm:',id);
      if(confirmId!==id)return;
      b.disabled=true;
      try{
        const result=await api('/api/admin-manage',{action:'delete-ride',id,confirmId});
        notice.textContent=result.archived?'Ride archived. Payment records retained. Any later capture that needs a refund will reappear here.':'Test ride deleted.';
        await refresh();
      }
      catch(error){notice.textContent=error.message;}
      finally{if(b.isConnected)b.disabled=false;}
      return;
    }
    if(b.dataset.ridePrepaid||b.dataset.closePrepaid){
      if(actionPending)return;
      if(b.dataset.closePrepaid&&!window.confirm('Cancel this booking? Any confirmed online payment will require a refund.'))return;
      actionPending=true;
      b.disabled=true;
      try{
        if(b.dataset.closePrepaid){
          await api('/api/ride-action',{id:b.dataset.closePrepaid,action:'cancel'});
          notice.textContent='Booking cancelled.';
        }else await finishPrepaidCheckout(b.dataset.ridePrepaid);
      }catch(error){notice.textContent=error.message;}
      finally{actionPending=false;b.disabled=false;}
      await refresh().catch(error=>{notice.textContent=error.message;});
      return;
    }
    if(b.dataset.rideRazorpay){
      if(b.disabled)return;
      b.disabled=true;
      try{
        const result=await openRazorpay('ride_fare',b.dataset.rideRazorpay);
        if(result.failed){
          failedPayments.add(b.dataset.rideRazorpay);
          notice.textContent='Payment attempt failed. You can retry.';
          await refresh();
        }else if(!result.cancelled){
          failedPayments.delete(b.dataset.rideRazorpay);
          notice.textContent=result.paid?'Payment received.':'Payment is being confirmed.';
          await refresh();
        }
      }catch(error){notice.textContent=error.message;}
      finally{if(b.isConnected)b.disabled=false;}
      return;
    }
    if(b.hasAttribute('data-ride-done')||b.hasAttribute('data-ride-history')){
      receiptRideId=b.dataset.rideHistory||null;
      if(b.hasAttribute('data-ride-done'))showHistory=false;
      await refresh().catch(error=>{notice.textContent=error.message;});
      return;
    }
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
    if(b.dataset.rideTab){adminTab=b.dataset.rideTab;adminPriceRefreshRequested=true;try{await refresh();}finally{adminPriceRefreshRequested=false;}return;}
    if(b.matches('[data-trip-share]')){
      b.disabled=true;
      try{
        const {url}=await api('/api/ride-safety',{action:'share',rideId:b.dataset.tripShare});
        if(navigator.share)await navigator.share({title:'MoveRoute live trip',url});
        else {await navigator.clipboard.writeText(url);notice.textContent='Trip link copied.';}
      }catch(error){if(error.name!=='AbortError')notice.textContent=error.message;}
      finally{b.disabled=false;}
    }
    if(b.matches('[data-trip-sos]')&&window.confirm('Send an SOS alert to MoveRoute for this ride?')){
      try{await api('/api/ride-safety',{action:'sos',rideId:b.dataset.tripSos});notice.textContent='SOS sent to MoveRoute.';}
      catch(error){notice.textContent=error.message;}
    }

  });
  root.addEventListener('toggle',async e=>{
    const details=e.target.closest('.ride-detail');
    if(!details?.open||!details.querySelector('.ride-detail-content'))return;
    try{
      const result=await api('/api/ride-details',{id:details.dataset.rideId});
      details.querySelector('.ride-detail-content').innerHTML=`<h4>Timeline</h4>${result.events.map(t=>`<p>${clean(statuses[t.status]||t.status)} · ${new Date(t.created_at).toLocaleString('en-IN')}</p>`).join('')}<h4>Messages</h4>${result.messages.map(m=>`<p><strong>${clean(m.category||m.name)}</strong>: ${clean(m.message)}</p>`).join('')||'<p>No messages.</p>'}`;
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
  async function finishPrepaidCheckout(id){
    try{
      const result=await openRazorpay('ride_prepaid',id);
      if(result.paid){
        notice.textContent='';
        await api('/api/ride-dispatch',{}).catch(()=>{});
      }else{
        notice.textContent=result.failed?'Payment failed. Retry when ready.':result.cancelled?'Checkout closed. You can resume your payment.':'Waiting for payment confirmation.';
      }
    }catch(error){notice.textContent=error.message;}
  }
  root.addEventListener('submit',e=>{
    const form=e.target;
    if(!(form instanceof HTMLFormElement))return;
    e.stopPropagation();
    if(form.matches('#ride-book-form')){
      if(bookingPending){e.preventDefault();return;}
      submitForm(e,async values=>{
        const destinationLat=form.elements.drop.dataset.placeLat,destinationLng=form.elements.drop.dataset.placeLng;
        if(!inJaipur(values.pickupLat,values.pickupLng)||!inJaipur(destinationLat,destinationLng)){
          throw new Error('Choose pickup and drop points within the Jaipur service area.');
        }
        bookingPending=true;
        notice.textContent='Confirming booking…';
        try{
          const created=await api('/api/ride-book',{...values,quotedFare:form.dataset.quotedFare?Number(form.dataset.quotedFare):null,destinationLat,destinationLng,scheduledAt:values.pickupMode==='later'&&values.scheduledAt?new Date(values.scheduledAt+'+05:30').toISOString():null,consent:form.elements.consent.checked});
          updateFocus(rideNavigationFocus(role,[created]));
          customerDraft=null;
          const active=document.activeElement;
          if(active instanceof HTMLElement)active.blur();
          form.remove();
          notice.textContent='';
          bookingPending=false;
          await refresh().catch(()=>{notice.textContent='Tap Refresh to check ride '+created.id+'.';});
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
      if(actionPending){e.preventDefault();return;}
      submitForm(e,async values=>{
        if(form.dataset.action==='cancel'&&!form.elements.reason){
          if(!window.confirm('Cancel this scheduled ride?'))return;
          values.reason='Scheduled ride cancelled';
        }
        if(values.reason==='other')values.reason=values.reasonDetail.trim();
        delete values.reasonDetail;
        actionPending=true;
        let result;
        try{
        if(form.dataset.action==='rate')values.feedbackTags=ratingTags('customer',new FormData(form).getAll('feedbackTags'));
        const isPayment=form.dataset.action==='collect_payment';
        if(isPayment)ridePayment?.validate(form,values.paymentMethod);
        result=await api('/api/ride-action',{...values,action:form.dataset.action,id:form.dataset.id,rating:values.rating?Number(values.rating):undefined,paymentReceived:isPayment});
        actionErrors.delete(`${form.dataset.id}:${form.dataset.action}`);
        if(['accept','decline'].includes(form.dataset.action))buzzer?.stop();
        if(form.dataset.action==='start'){
          form.elements.code?.blur();
          clearOtpViewport();
        }
        notice.textContent=result.dropConfirmation==='pending'?'Waiting for Customer to confirm drop.':result.dropConfirmation==='declined'?'Ride stays in progress.':result.helpCategory?'Help request sent · '+result.ticketId.slice(0,8):form.dataset.action==='accept'?'Ride accepted. Go to pickup.':form.dataset.action==='decline'?'Ride declined.':isPayment?'Payment recorded.':form.dataset.action==='arrive'?'':'Ride updated.';
        if(isPayment){
          ridePayment?.clear(form.dataset.id);
          window.dispatchEvent(new CustomEvent('moveroute:payment-collected',{detail:{id:form.dataset.id}}));
        }
        } finally {actionPending=false;}
        await refresh();
        if(result.helpCategory){
          form.reset();
          const detail=view.querySelector(`[data-ride-id="${form.dataset.id}"]`);
          if(detail){detail.open=false;detail.open=true;}
        }
        if(form.dataset.action==='rate')notice.textContent='Rating saved.';
      });
    }
  });
  poll();
  return {refresh,stop};
}
