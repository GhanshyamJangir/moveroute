/* MoveRoute mobile pilot improvements. Does not intercept payment / OTP actions. */
(()=>{
  if(!['/customer','/picker'].includes(location.pathname))return;
  if(window.__mrPilotUX)return;window.__mrPilotUX=true;
  const css=document.createElement('link');css.rel='stylesheet';css.href='/mr-pilot-ux.css?v=1';document.head.append(css);
  function enhanceForm(form){
    if(form.dataset.mrPilotDone)return;
    const distance=form.elements.namedItem('distance');const pickup=form.elements.namedItem('pickup');const drop=form.elements.namedItem('drop');
    if(!distance||!pickup||!drop)return;
    form.dataset.mrPilotDone='1';
    distance.required=false;
    const label=distance.closest('label');if(label)label.hidden=true;
    form.querySelector('.ride-preview-route')?.remove();
    // The submit button itself explicitly confirms the entered booking details.
    const consent=form.elements.namedItem('consent');if(consent){consent.checked=true;const checkboxLabel=consent.closest('label');if(checkboxLabel)checkboxLabel.hidden=true;}
    const display=form.querySelector('[data-ride-trip-time]');
    display.textContent='Choose pickup and drop';
    /* MR_STABLE_ROUTE_V2: one routing lookup per unchanged GPS + destination. */
    let attempts=0,seq=0,timer=null,routeKey='',inFlight=false,pendingKey='';
    const routeStorageKey='mrRouteEstimateV2';
    const keyFor=()=>[pickup.value.trim().toLowerCase(),drop.value.trim().toLowerCase(),form.elements.namedItem('pickupLat')?.value,form.elements.namedItem('pickupLng')?.value,drop.dataset.placeLat,drop.dataset.placeLng].join('|');
    const readRoute=key=>{
      try{const info=JSON.parse(sessionStorage.getItem(routeStorageKey)||'null');return info?.key===key&&Date.now()-info.savedAt<30*60*1000?info.value:null;}catch{return null;}
    };
    const saveRoute=(key,value)=>{try{sessionStorage.setItem(routeStorageKey,JSON.stringify({key,value,savedAt:Date.now()}));}catch{}};
    const useRoute=async(key,value)=>{
      if(!form.isConnected||key!==keyFor())return;
      distance.value=String(value.distanceKm);routeKey=key;
      display.textContent='About '+value.etaMinutes+' min trip · '+value.distanceKm+' km';
      form.dispatchEvent(new Event('input',{bubbles:false}));
    };
    const update=async()=>{
      const from=pickup.value.trim(),to=drop.value.trim(),lat=form.elements.namedItem('pickupLat')?.value,lng=form.elements.namedItem('pickupLng')?.value;
      if(document.activeElement===drop&&!drop.dataset.placeLat)return;
      const key=keyFor();
      if(!from||!to||!lat||!lng||!drop.dataset.placeLat){distance.value='';routeKey='';display.textContent='Select pickup and drop in Jaipur';return;}
      if(key===routeKey&&Number(distance.value)>0)return;
      if(inFlight&&pendingKey===key)return;
      const cached=readRoute(key);
      if(cached){await useRoute(key,cached);return;}
      const mySeq=++seq;inFlight=true;pendingKey=key;distance.value='';display.textContent='Calculating route…';
      try{
        const res=await fetch('/api/ride-road-estimate',{method:'POST',signal:AbortSignal.timeout(11000),headers:{'Content-Type':'application/json'},credentials:'same-origin',body:JSON.stringify({pickupLat:lat,pickupLng:lng,destination:to,destinationLat:drop.dataset.placeLat,destinationLng:drop.dataset.placeLng})});
        const value=await res.json();if(mySeq!==seq||!form.isConnected||key!==keyFor())return;
        if(!res.ok)throw Error(value.error||'Route unavailable');
        if(!Number.isFinite(value.distanceKm)||value.distanceKm<=0||!Number.isFinite(value.etaMinutes))throw Error('Route estimate unavailable');
        attempts=0;saveRoute(key,value);await useRoute(key,value);
      }catch(err){if(mySeq===seq&&form.isConnected&&key===keyFor()){distance.value='';
        if(attempts<2&&(err.name==='TimeoutError'||err.name==='TypeError')){
          display.textContent='Reconnecting to route…';
          clearTimeout(timer);timer=setTimeout(()=>{if(form.isConnected&&key===keyFor())void update();},1200*(++attempts));
        }else display.textContent=err.message||'Route unavailable';}}
      finally{if(mySeq===seq){inFlight=false;pendingKey='';}}
    };
    const schedule=()=>{
      clearTimeout(timer);
      const key=keyFor();if(key===routeKey&&Number(distance.value)>0)return;
      if(key!==routeKey){attempts=0;
        distance.value='';
        routeKey='';
        display.textContent=pickup.value.trim()&&drop.value.trim()&&form.elements.pickupLat.value
          ?'Calculating route…':'Choose your pickup and destination';
        form.dispatchEvent(new Event('input'));
      }
      timer=setTimeout(update,350);
    };
    for(const field of [pickup,drop]){
      field.addEventListener('input',()=>{
        distance.value='';routeKey='';
        display.textContent='Choose your pickup and destination';
        form.dispatchEvent(new Event('input'));
      });
      field.addEventListener('change',schedule);
    }
    drop.addEventListener('blur',schedule);
    form.addEventListener('submit',e=>{
      if(!form.querySelector('.ride-vehicle-step').hidden&&Number(distance.value)>0&&keyFor()===routeKey&&drop.dataset.placeLat)return;
      e.preventDefault();e.stopImmediatePropagation();display.textContent='Choose both addresses and wait for the fare.';
      if(document.activeElement===drop)drop.blur();
      schedule();
    },true);
    if(drop.value&&form.elements.namedItem('pickupLat')?.value)schedule();
  }
  function decorate(){
    document.querySelectorAll('#ride-book-form').forEach(enhanceForm);
  }
  let pending=false;const observer=new MutationObserver(()=>{if(pending)return;pending=true;requestAnimationFrame(()=>{pending=false;decorate();});});
  observer.observe(document.body,{subtree:true,childList:true});decorate();
})();
