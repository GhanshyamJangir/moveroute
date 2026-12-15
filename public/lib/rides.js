import {api,escape,rupee,handleSubmit} from '/lib/ui.js';
const clean=value=>escape(value??'');
const labels={bike:'Bike',auto:'Auto / Tuk Tuk',cab:'Cab'};
const statuses={searching:'Finding Captain',offered:'Request sent to Captain',accepted:'Captain accepted',arrived:'Captain arrived',in_progress:'Ride in progress',completed:'Ride completed',cancelled:'Cancelled'};
const activeStatuses=new Set(['searching','offered','accepted','arrived','in_progress']);
const mapLink=(lat,lng)=>`https://www.openstreetmap.org/?mlat=${encodeURIComponent(lat)}&mlon=${encodeURIComponent(lng)}#map=16/${encodeURIComponent(lat)}/${encodeURIComponent(lng)}`;
function quote(s,type,d){return Math.max(Number(s[`${type}_minimum`]),Number(s[`${type}_base`])+Math.max(0,Math.ceil(d-Number(s.included_km)))*Number(s[`${type}_per_km`]));}
function customerForm(s){return `<section class="card ride-book-panel"><h3>Book a ride</h3><p class="muted">Select a ride and share your current pickup GPS. Captains are automatically offered nearby requests.</p>
  <form id="ride-book-form" class="ride-form">
   <label>Ride type<select name="vehicleType" required>${Object.entries(labels).map(([type,label])=>`<option value="${type}">${label}</option>`).join('')}</select></label>
   <label>Pickup address<input name="pickup" placeholder="e.g. Jaipur Railway Station" minlength="5" maxlength="240" required></label>
   <label>Destination address<input name="drop" placeholder="Enter destination" minlength="5" maxlength="240" required></label>
   <div class="ride-gps-row"><button type="button" class="button secondary ride-use-gps">Use my current GPS as pickup</button><span id="ride-gps-status">Pickup GPS not captured yet.</span></div>
   <input type="hidden" name="pickupLat"><input type="hidden" name="pickupLng">
   <label>Estimated travel distance (km)<input name="distance" type="number" min="0.1" max="100" step="0.1" required placeholder="Enter approximate road km"></label>
   <div class="parcel-quote ride-quote" aria-live="polite">Select ride type and distance.</div>
   <p class="muted">No routing API connected yet. Distance is customer-entered and the displayed fare is an estimate. Payment is not collected here. Cancellation is free before acceptance; after acceptance, a provisional fee of up to 10% (capped at ₹100) may apply, with a free grace period and valid-reason review.</p>
   <label class="check"><input type="checkbox" name="consent" required> I confirm pickup GPS and route details are correct.</label>
   <button class="button primary" type="submit">Find my Captain</button><p role="alert" class="form-error"></p>
  </form></section>`;}
function rideActions(r,role){
  const id=clean(r.id);
  let html='';
  if(role==='picker'&&r.status==='offered')html+=`<div class="ride-callout"><strong>New ride request · Respond before ${new Date(r.offer_expires_at).toLocaleTimeString('en-IN')}</strong><div class="ride-action-row"><form class="ride-action" data-id="${id}" data-action="accept"><button class="button primary">Accept ride</button></form><form class="ride-action" data-id="${id}" data-action="decline"><button class="button secondary">Decline</button></form></div></div>`;
  if(role==='picker'&&r.status==='accepted')html+=`<form class="ride-action" data-id="${id}" data-action="arrive"><button class="button primary">I have arrived at pickup</button></form>`;
  if(role==='picker'&&r.status==='arrived')html+=`<form class="ride-action" data-id="${id}" data-action="start"><label>Customer pickup code<input name="code" pattern="[0-9]{6}" inputmode="numeric" maxlength="6" required autocomplete="off"></label><button class="button primary">Verify code & start ride</button></form>`;
  if(role==='picker'&&['accepted','arrived'].includes(r.status))html+=`<form class="ride-action" data-id="${id}" data-action="captain_cancel"><label>Cannot complete this ride? Enter a reason<input name="reason" minlength="3" maxlength="300" required></label><button class="button secondary">Cancel and reassign</button></form>`;
  if(role==='picker'&&r.status==='in_progress')html+=`<form class="ride-action" data-id="${id}" data-action="finish"><button class="button primary">Complete ride</button></form>`;
  if(role!=='picker'&&['searching','offered','accepted','arrived'].includes(r.status))html+=`<form class="ride-action" data-id="${id}" data-action="cancel"><label>Cancellation reason<input name="reason" minlength="3" maxlength="300" required placeholder="Tell us why"></label><p class="muted">${r.cancellation_preview_fee?`Estimated cancellation fee: ${rupee(r.cancellation_preview_fee)} (provisional, no online charge). Admin can review valid reasons.`:'Cancellation is free at this stage.'}</p><button class="button secondary">Cancel ride</button></form>`;
  if(role==='admin'&&r.status==='cancelled'&&r.cancellation_fee_status==='provisional')html+=`<form class="ride-action" data-id="${id}" data-action="waive"><p>Provisional fee: ${rupee(r.cancellation_fee)}</p><button class="button secondary">Waive cancellation fee</button></form>`;
  if(role==='customer'&&r.status==='completed')html+=`<form class="ride-action" data-id="${id}" data-action="rate"><label>Captain rating<select name="rating">${[5,4,3,2,1].map(x=>`<option value="${x}">${x} stars</option>`).join('')}</select></label><label>Comment<input name="comment" maxlength="400"></label><button class="button secondary">Submit rating</button></form>`;
  return html;
}
function rideCard(r,role){
  return `<article class="card ride-card"><div class="section-title"><h3>${clean(labels[r.vehicle_type])} · ${clean(r.id)}</h3><span class="badge">${clean(statuses[r.status])}</span></div>
   <p><strong>${clean(r.pickup_address)} → ${clean(r.drop_address)}</strong></p>
   <div class="parcel-meta"><span>Estimated fare ${rupee(r.fare)}</span><span>Distance ${clean(r.distance_km)} km</span></div>
   ${r.status==='cancelled'?`<p>Cancellation fee: ${rupee(r.cancellation_fee||0)} ${r.cancellation_fee_status==='provisional'?'(provisional, not charged)':r.cancellation_fee_status==='waived'?'(waived)':'(free)'}</p>`:''}
   ${role==='admin'?`<p>Passenger: ${clean(r.customer_name)} · ${clean(r.customer_phone)}</p>`:''}
   <p>Captain: ${clean(r.captain_name||'Searching nearby Captains')}</p>
   ${r.captain_vehicle_no?`<p>Vehicle number: ${clean(r.captain_vehicle_no)}</p>`:''}
   ${role==='customer'&&activeStatuses.has(r.status)?`<div class="parcel-codes"><strong>Ride pickup code: ${clean(r.pickup_code)}</strong><p>Give this code only when your Captain arrives. Never give it before pickup.</p></div>`:''}
   ${role==='customer'&&r.captain_lat!=null&&r.captain_lng!=null?`<a href="${mapLink(r.captain_lat,r.captain_lng)}" target="_blank" rel="noopener">View Captain's last shared GPS location</a>`:''}
   ${rideActions(r,role)}
   <details class="ride-detail" data-ride-id="${clean(r.id)}"><summary>Timeline & in-app support</summary><div class="ride-detail-content">Open to load timeline.</div><form class="ride-action" data-id="${clean(r.id)}" data-action="message"><label>Support message<input name="message" maxlength="1000" required></label><button class="button secondary">Send message</button></form></details>
  </article>`;
}
function adminSettings(s){
  const fields=[['bike_base','Bike base fare'],['bike_per_km','Bike extra km'],['bike_minimum','Bike minimum fare'],['auto_base','Auto base fare'],['auto_per_km','Auto extra km'],['auto_minimum','Auto minimum fare'],['cab_base','Cab base fare'],['cab_per_km','Cab extra km'],['cab_minimum','Cab minimum fare'],['included_km','Included kilometres'],['commission_pct','Platform commission % (max 20)'],['max_search_km','Captain search radius (km)'],['offer_seconds','Captain response timeout (seconds)'],['cancel_free_grace_seconds','Free cancellation after accept (seconds)'],['cancel_percent','Cancellation % (max 10)'],['cancel_fee_cap','Cancellation fee cap (max Rs 100)']];
  return `<section class="card"><h3>Ride pricing & auto-assignment</h3><p>These settings are independent of parcel pricing. New rides use the saved rates. For regulatory review, keep at least 3 included kilometres and commission at 20% or less for driver-owned vehicles.</p>
    <form class="ride-settings-form ride-form">${fields.map(([name,label])=>`<label>${label}<input type="number" name="${name}" min="${name==='included_km'?3:0}" max="${name==='commission_pct'?20:name==='cancel_percent'?10:name==='cancel_fee_cap'?100:10000}" step="1" value="${s[name]}" required></label>`).join('')}
    <p class="muted">Cancellation before Captain accepts: free. After accept: within grace window free; otherwise provisional charge of configured percentage capped at ₹100. Valid reasons can be reviewed and waived by Admin. Nothing is collected by this website. Fare is an estimate based on user-entered km.</p>
    <p class="muted">Dispatch uses recently shared GPS and nearest straight-line distance. Only active approved Captains with matching vehicles get ride offers. Each offer expires automatically on the next polling request.</p>
    <button class="button primary">Save ride settings</button></form></section>`;
}
function captainAvailability(){return `<section class="card ride-captain-presence"><h3>Before accepting rides</h3><p>Go online, then enable GPS. Without recent GPS the system cannot find you for ride requests.</p><div class="ride-action-row"><button type="button" class="button primary ride-go-online">Go Online</button><button type="button" class="button secondary ride-location-start">Share my GPS</button></div><p class="muted">Keep this page open. Background location is not supported by this web version.</p></section>`;}
export function mountRides(root,role){
  let data=null,pollTimer=null,gpsWatch=null,busy=false;
  let customerDraft=null;
  let adminTab='requests';
  root.innerHTML='<section class="ride-workspace"><div class="section-title"><h2>Passenger Rides</h2><button class="button secondary ride-refresh" type="button">Refresh</button></div><p class="ride-message" role="status"></p><div class="ride-content"></div></section>';
  const view=root.querySelector('.ride-content'),notice=root.querySelector('.ride-message');
  const refresh=async()=>{
    // Periodic polling must not destroy an input while the customer is typing.
    const previous=view.querySelector('#ride-book-form');
    if(role==='customer'&&previous){
      customerDraft=Object.fromEntries(new FormData(previous));
      customerDraft.consent=previous.elements.consent.checked;
      customerDraft.gpsStatus=previous.querySelector('#ride-gps-status')?.textContent||'';
      if(previous.contains(document.activeElement)&&document.activeElement?.matches('input,textarea,select,.ride-use-gps'))return;
    }
    data=await api('/api/ride-list');
    const rides=data.rides||[];
    const count=rides.filter(r=>activeStatuses.has(r.status)).length;
    let html='';
    if(!data.enabled)html+='<p class="ride-disabled-note">Passenger rides are in development / disabled for public booking. Admin must enable them after compliance checks.</p>';
    if(role==='customer'){
      if(data.enabled&&count===0)html+=customerForm(data.settings);
      else if(count>0)html+='<p class="ride-callout">You have an active ride. Track its progress below.</p>';
    }
    if(role==='picker')html+=captainAvailability();
    if(role==='admin'){
      html+=`<div class="parcel-admin-meta"><div class="card"><strong>${rides.length}</strong><small>Total ride bookings</small></div><div class="card"><strong>${count}</strong><small>Active requests</small></div><div class="card"><strong>${data.onlineCaptains}</strong><small>Captains online</small></div><div class="card"><strong>${rupee(rides.filter(r=>r.status==='completed').reduce((t,r)=>t+Number(r.commission),0))}</strong><small>Recorded commission</small></div></div>`;
      html+=`<nav class="ride-admin-tabs"><button type="button" class="button ${adminTab==='requests'?'primary':'secondary'}" data-ride-tab="requests">Ride Requests</button><button type="button" class="button ${adminTab==='pricing'?'primary':'secondary'}" data-ride-tab="pricing">Pricing & Dispatch</button></nav>`;
      if(adminTab==='pricing')html+=adminSettings(data.settings);
    }
    if(role!=='admin'||adminTab==='requests')html+=`<h3>${role==='picker'?'My ride requests':role==='customer'?'My ride history':'All ride requests'} (${rides.length})</h3><div class="ride-cards">${rides.map(r=>rideCard(r,role)).join('')||'<p class="empty">No passenger rides yet.</p>'}</div>`;
    view.innerHTML=html;
    const form=view.querySelector('#ride-book-form');
    if(form){
      if(role==='customer'&&customerDraft){
        for(const [name,value] of Object.entries(customerDraft)){
          const field=form.elements.namedItem(name);
          if(!field||name==='gpsStatus')continue;
          if(field.type==='checkbox')field.checked=Boolean(value);
          else field.value=String(value??'');
        }
        if(customerDraft.gpsStatus)form.querySelector('#ride-gps-status').textContent=customerDraft.gpsStatus;
      }
      const showPrice=()=>{
        const d=Number(form.elements.distance.value),type=form.elements.vehicleType.value;
        form.querySelector('.ride-quote').textContent=d>0&&d<=100?`Estimated fare: ${rupee(quote(data.settings,type,d))}`:'Enter estimated distance to see the fare.';
      };
      form.addEventListener('input',showPrice);showPrice();
    }
  };
  const poll=async()=>{
    if(busy||document.hidden||root.hidden||!root.isConnected)return;
    busy=true;
    try{if(data?.enabled)await api('/api/ride-dispatch',{});await refresh();}
    catch(error){notice.textContent=error.message;}
    finally{busy=false;}
  };
  const stopGps=()=>{if(gpsWatch!==null&&navigator.geolocation)navigator.geolocation.clearWatch(gpsWatch);gpsWatch=null;};
  const stop=()=>{if(pollTimer!==null)clearInterval(pollTimer);pollTimer=null;stopGps();};
  window.addEventListener('pagehide',stop,{once:true});
  pollTimer=setInterval(poll,10000);
  root.addEventListener('click',async e=>{
    const b=e.target.closest('button');if(!b)return;
    if(b.matches('.ride-refresh')){customerDraft=null;await poll();return;}
    if(b.dataset.rideTab){adminTab=b.dataset.rideTab;await refresh();return;}
    if(b.matches('.ride-use-gps')){
      const form=view.querySelector('#ride-book-form');
      if(!navigator.geolocation){notice.textContent='Location not supported.';return;}
      b.disabled=true;
      navigator.geolocation.getCurrentPosition(pos=>{
        form.elements.pickupLat.value=pos.coords.latitude.toFixed(6);
        form.elements.pickupLng.value=pos.coords.longitude.toFixed(6);
        form.querySelector('#ride-gps-status').textContent='Current GPS captured (accuracy ±'+Math.round(pos.coords.accuracy)+' metres).';
        b.disabled=false;
      },err=>{notice.textContent='Location permission needed: '+err.message;b.disabled=false;},{enableHighAccuracy:true,maximumAge:10000,timeout:15000});
      return;
    }
    if(b.matches('.ride-go-online')){
      try{await api('/api/parcel-presence',{action:'online',online:true});notice.textContent='Online. Now share GPS to receive ride requests.';await poll();}
      catch(err){notice.textContent=err.message;}
      return;
    }
    if(b.matches('.ride-location-start')){
      if(gpsWatch!==null){stopGps();b.textContent='Share my GPS';notice.textContent='GPS sharing stopped.';return;}
      if(!navigator.geolocation){notice.textContent='GPS not supported.';return;}
      b.textContent='Stop GPS';
      let last=0;
      gpsWatch=navigator.geolocation.watchPosition(async pos=>{
        if(Date.now()-last<12000)return;last=Date.now();
        try{await api('/api/parcel-presence',{action:'location',lat:pos.coords.latitude,lng:pos.coords.longitude});notice.textContent='GPS updated at '+new Date().toLocaleTimeString('en-IN');}
        catch(err){notice.textContent=err.message;}
      },err=>{notice.textContent=err.message;stopGps();b.textContent='Share my GPS';},{enableHighAccuracy:true,timeout:15000,maximumAge:5000});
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
  root.addEventListener('submit',e=>{
    const form=e.target;
    if(form.matches('#ride-book-form')){
      handleSubmit(e,async values=>{
        await api('/api/ride-book',{...values,consent:form.elements.consent.checked});
        customerDraft=null;
        if(document.activeElement instanceof HTMLElement)document.activeElement.blur();
        notice.textContent='Ride requested. The nearest eligible Captain is being contacted.';
        await poll();
      });return;
    }
    if(form.matches('.ride-settings-form')){
      handleSubmit(e,async values=>{await api('/api/ride-settings',Object.fromEntries(Object.entries(values).map(([k,v])=>[k,Number(v)])));notice.textContent='Ride settings saved.';await refresh();});return;
    }
    if(form.matches('.ride-action')){
      handleSubmit(e,async values=>{
        await api('/api/ride-action',{...values,action:form.dataset.action,id:form.dataset.id,rating:values.rating?Number(values.rating):undefined});
        notice.textContent='Ride updated.';await poll();
      });
    }
  });
  poll();
  return {refresh,stop};
}
