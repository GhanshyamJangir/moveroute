import {inJaipur} from '/lib/jaipur-zone.js';
const searchIcon='<span class="ride-search-glyph" aria-hidden="true"></span>';
const pinIcon='<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2a8 8 0 0 0-8 8c0 5.2 8 12 8 12s8-6.8 8-12a8 8 0 0 0-8-8Zm0 11a3 3 0 1 1 0-6 3 3 0 0 1 0 6Z"/></svg>';

export function placeField(name,label,placeholder){
  return `<div class="ride-place ride-place-${name}"><input type="hidden" name="${name}"><button type="button" class="ride-place-trigger" data-place-trigger="${name}" aria-haspopup="dialog">${pinIcon}<span><small>${label}</small><strong data-place-value data-placeholder="${placeholder}">${placeholder}</strong></span>${searchIcon}</button></div>`;
}

let deniedAutomaticPickup=false;
export function mountRidePlaces(form){
  const isRide=form.id==='ride-book-form';
  const dialog=document.createElement('dialog');
  dialog.className='jaipur-address-search'+(isRide?' ride-approved-search':'');
  const titleId=form.id+'-address-title',resultsId=form.id+'-address-results';
  dialog.setAttribute('aria-labelledby',titleId);
  dialog.innerHTML=`<div class="jaipur-address-panel">
    ${isRide?'<img class="ride-search-logo" src="/moveroute-logo.png" alt="MoveRoute">':''}
    <header><button type="button" data-address-back aria-label="Back">‹</button><h2 id="${titleId}"></h2></header>
    <label><span class="sr-only">Search Jaipur address</span><input type="search" data-address-query placeholder="Area, landmark or address" maxlength="120" autocomplete="off" role="combobox" aria-autocomplete="list" aria-controls="${resultsId}" aria-expanded="false"></label>
    ${isRide?`<div data-pickup-actions hidden>
      <button class="button secondary" type="button" data-use-pickup-gps>Use current location</button>
      <button class="button secondary" type="button" data-clear-pickup hidden>Clear pickup</button>
    </div>`:''}
    <p data-address-status role="status"></p>
    <div data-google-results hidden><ul id="${resultsId}" role="listbox" aria-label="Jaipur addresses"></ul><small class="jaipur-google-attribution" translate="no">Google Maps</small></div>
    <button class="button secondary" type="button" data-address-more hidden>Search more in Jaipur</button>
    </div>`;
  form.append(dialog);
  const search=dialog.querySelector('[data-address-query]');
  const results=dialog.querySelector('ul');
  const status=dialog.querySelector('[data-address-status]');
  const googleResults=dialog.querySelector('[data-google-results]');
  const more=dialog.querySelector('[data-address-more]');
  const pickup=form.elements.pickup;
  const pickupActions=dialog.querySelector('[data-pickup-actions]');
  const useGps=dialog.querySelector('[data-use-pickup-gps]');
  const clearPickup=dialog.querySelector('[data-clear-pickup]');
  let field='',timer,request,options=[],active=-1,selecting=false;

  function sync(name){
    const label=form.querySelector('[data-place-trigger="'+name+'"] [data-place-value]');
    label.textContent=form.elements[name].value||label.dataset.placeholder;
  }
  function close(){
    clearTimeout(timer);
    request?.abort();
    selecting=false;
    if(dialog.open)dialog.close();
  }
  async function lookup(params,signal){
    const response=await fetch('/api/jaipur-address-search?'+new URLSearchParams(params),{signal,cache:'no-store'});
    const data=await response.json();
    if(!response.ok)throw Error(data.error);
    return data;
  }
  async function select(place){
    if(!place||selecting)return;
    selecting=true;
    clearTimeout(timer);
    request?.abort();
    const controller=new AbortController();
    request=controller;
    status.textContent='Confirming address…';
    more.disabled=true;
    try{
      const data=await lookup({placeId:place.id},controller.signal);
      if(controller.signal.aborted||!dialog.open||!form.isConnected)return;
      const input=form.elements[field];
      input.value=data.place.label;
      if(field==='pickup'){
        if(form.elements.pickupLandmark&&(Number(form.elements.pickupLat.value)!==Number(data.place.lat)||Number(form.elements.pickupLng.value)!==Number(data.place.lng)))form.elements.pickupLandmark.value='';
        form.elements.pickupLat.value=data.place.lat;
        form.elements.pickupLng.value=data.place.lng;
      }else{
        input.dataset.placeLat=data.place.lat;
        input.dataset.placeLng=data.place.lng;
      }
      close();
      input.dispatchEvent(new Event('change',{bubbles:true}));
    }catch(error){
      if(!controller.signal.aborted&&dialog.open)status.textContent=error.message;
    }finally{
      if(request===controller){selecting=false;more.disabled=false;}
    }
  }
  function show(places){
    options=places;
    googleResults.hidden=places.length===0;
    search.setAttribute('aria-expanded',String(places.length>0));
    active=-1;
    search.removeAttribute('aria-activedescendant');
    results.replaceChildren(...places.map((place,index)=>{
      const row=document.createElement('li');
      row.id=resultsId+'-'+index;
      row.setAttribute('role','option');
      row.setAttribute('aria-selected','false');
      const name=document.createElement('strong'),area=document.createElement('small');
      name.textContent=place.name;
      area.textContent=place.area;
      row.append(name);
      if(place.area)row.append(area);
      row.addEventListener('click',()=>void select(place));
      return row;
    }));
  }
  function runSearch(full=false){
    clearTimeout(timer);
    request?.abort();
    selecting=false;
    more.hidden=true;
    more.disabled=false;
    const q=search.value.trim();
    show([]);
    status.textContent=q.length<3?'':'Searching Jaipur…';
    if(q.length<3)return;
    timer=setTimeout(async()=>{
      const controller=new AbortController();
      request=controller;
      try{
        const data=await lookup(full?{q,mode:'more'}:{q},controller.signal);
        if(!dialog.open||controller.signal.aborted||search.value.trim()!==q)return;
        show(data.places);
        more.hidden=full;
        status.textContent=options.length?'':'No matches. Add the locality or PIN code.';
      }catch(error){
        if(!controller.signal.aborted&&dialog.open)status.textContent=error.message;
      }
    },full?0:180);
  }
  function open(name,value=''){
    field=name;
    dialog.querySelector('h2').textContent=name==='pickup'?'Pickup address':form.id==='parcel-booking-form'?'Delivery address':'Drop address';
    if(pickupActions){
      pickupActions.hidden=name!=='pickup';
      useGps.hidden=!navigator.geolocation;
      clearPickup.hidden=!pickup.value;
    }
    search.value=value;
    if(!dialog.open)dialog.showModal();
    search.focus();
    search.setSelectionRange(search.value.length,search.value.length);
    runSearch();
  }

  function setPickup(label,lat='',lng=''){
    if(form.elements.pickupLandmark)form.elements.pickupLandmark.value='';
    pickup.value=label;
    form.elements.pickupLat.value=lat;
    form.elements.pickupLng.value=lng;
    pickup.dispatchEvent(new Event('change',{bubbles:true}));
  }
  function locatePickup(interactive){
    if(interactive){
      clearTimeout(timer);
      request?.abort();
      selecting=false;
      show([]);
      more.hidden=true;
      status.textContent='Finding current location…';
    }
    const controller=new AbortController();
    if(interactive)request=controller;
    const canApply=()=>form.isConnected&&!controller.signal.aborted&&
      (interactive?dialog.open&&field==='pickup':!pickup.value&&!(dialog.open&&field==='pickup'));
    navigator.geolocation.getCurrentPosition(async ({coords:{latitude:lat,longitude:lng}})=>{
      if(!canApply())return;
      if(!inJaipur(lat,lng)){
        if(interactive)status.textContent='Current location is outside Jaipur. Search for your pickup address.';
        return;
      }
      let label='Current location · '+lat.toFixed(5)+', '+lng.toFixed(5);
      try{
        const {label:address}=await lookup({mode:'reverse',lat,lng},AbortSignal.timeout(4500));
        if(address)label=address;
      }catch{/* The GPS pin remains usable when reverse geocoding fails. */}
      if(!canApply())return;
      if(interactive)close();
      setPickup(label,lat,lng);
    },error=>{
      if(!interactive&&error.code===1)deniedAutomaticPickup=true;
      if(interactive&&canApply())status.textContent=error.code===1?
        'Allow location access or search for your pickup address.':'Current location unavailable. Try again or search for an address.';
    },{enableHighAccuracy:true,timeout:10000,maximumAge:interactive?0:15000});
  }
  if(!isRide&&navigator.geolocation&&!deniedAutomaticPickup&&!pickup.value)locatePickup(false);
  useGps?.addEventListener('click',()=>locatePickup(true));
  clearPickup?.addEventListener('click',()=>{
    close();
    setPickup('');
  });

  for(const name of ['pickup','drop']){
    form.querySelector('[data-place-trigger="'+name+'"]').addEventListener('click',()=>open(name));
    form.elements[name].addEventListener('change',()=>sync(name));
  }
  form.addEventListener('moveroute:search-place',event=>open(event.detail.name,event.detail.query));
  dialog.addEventListener('cancel',event=>{event.preventDefault();close();});
  dialog.querySelector('[data-address-back]').addEventListener('click',close);
  more.addEventListener('click',()=>runSearch(true));
  search.addEventListener('input',event=>{event.stopPropagation();if(!event.isComposing)runSearch();});
  search.addEventListener('compositionend',()=>runSearch());
  search.addEventListener('keydown',event=>{
    if(event.isComposing)return;
    if(event.key==='Enter'){
      event.preventDefault();
      if(active>=0)void select(options[active]);
      else if(!more.hidden&&!selecting)runSearch(true);
      return;
    }
    if(!options.length||(event.key!=='ArrowDown'&&event.key!=='ArrowUp'))return;
    event.preventDefault();
    active=event.key==='ArrowDown'?(active+1)%options.length:active<=0?options.length-1:active-1;
    [...results.children].forEach((row,index)=>row.setAttribute('aria-selected',String(index===active)));
    search.setAttribute('aria-activedescendant',results.children[active].id);
    results.children[active].scrollIntoView({block:'nearest'});
  });
}
