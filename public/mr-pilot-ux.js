/* MoveRoute mobile pilot improvements. Does not intercept payment / OTP actions. */
(()=>{
  if(!['/customer','/picker'].includes(location.pathname))return;
  if(window.__mrPilotUX)return;window.__mrPilotUX=true;
  const captain=location.pathname==='/picker';
  const css=document.createElement('link');css.rel='stylesheet';css.href='/mr-pilot-ux.css?v=1';document.head.append(css);
  const symbols={bike:'🏍️',auto:'🛺',tuktuk:'🛺',cab:'🚗',mini_truck:'🚚',big_truck:'🚛'};
  let vehicle='';
  let mapLoader;
  const getLeaflet=()=>{
    if(window.L)return Promise.resolve(window.L);
    if(mapLoader)return mapLoader;
    mapLoader=new Promise((resolve,reject)=>{
      if(!document.querySelector('link[data-mr-road-map]')){
        const style=document.createElement('link');style.rel='stylesheet';style.href='https://unpkg.com/leaflet@1.9.4/dist/leaflet.css';style.dataset.mrRoadMap='1';document.head.append(style);
      }
      const script=document.createElement('script');script.src='https://unpkg.com/leaflet@1.9.4/dist/leaflet.js';script.async=true;
      script.onload=()=>window.L?resolve(window.L):reject(Error('Map not available'));
      script.onerror=()=>reject(Error('Map not available'));document.head.append(script);
    });return mapLoader;
  };
  if(captain){fetch('/api/captain-vehicle',{credentials:'same-origin'}).then(r=>r.ok?r.json():null).then(data=>{vehicle=data?.vehicleType||'';decorate();}).catch(()=>{});}
  function addText(el,selector,text){let node=el.querySelector(selector);if(!node){node=document.createElement('p');node.className=selector.slice(1);el.append(node);}node.textContent=text;return node;}
  function enhanceForm(form){
    if(form.dataset.mrPilotDone)return;
    const distance=form.elements.namedItem('distance');const pickup=form.elements.namedItem('pickup');const drop=form.elements.namedItem('drop');
    if(!distance||!pickup||!drop)return;
    form.dataset.mrPilotDone='1';
    const label=distance.closest('label');if(label)label.hidden=true;
    form.querySelector('.ride-preview-route')?.remove();
    // The submit button itself explicitly confirms the entered booking details.
    const consent=form.elements.namedItem('consent');if(consent){consent.checked=true;const checkboxLabel=consent.closest('label');if(checkboxLabel)checkboxLabel.hidden=true;}
    const display=document.createElement('p');display.className='mr-road-state';display.setAttribute('aria-live','polite');display.textContent='Enter pickup, destination and allow GPS';
    label?.after(display);
    const mapBox=document.createElement('div');mapBox.className='mr-road-preview';mapBox.hidden=true;
    display.after(mapBox);
    let routeMap=null,routeLine=null;
    const drawRoute=async(points)=>{
      if(!Array.isArray(points)||points.length<2||!form.isConnected)return;
      try{
        const L=await getLeaflet();if(!form.isConnected)return;
        mapBox.hidden=false;
        if(!routeMap){routeMap=L.map(mapBox,{zoomControl:false,scrollWheelZoom:false});
          L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:18,attribution:'© OpenStreetMap contributors'}).addTo(routeMap);}
        if(routeLine)routeLine.remove();
        routeLine=L.polyline(points,{color:'#24558d',weight:5}).addTo(routeMap);
        routeMap.fitBounds(routeLine.getBounds(),{padding:[20,20],maxZoom:15});
        requestAnimationFrame(()=>routeMap?.invalidateSize());
      }catch{mapBox.hidden=true;}
    };
    let seq=0,timer=null,routeKey='',inFlight=false;
    const update=async()=>{
      const from=pickup.value.trim(),to=drop.value.trim(),lat=form.elements.namedItem('pickupLat')?.value,lng=form.elements.namedItem('pickupLng')?.value;
      const key=`${from}|${to}|${lat}|${lng}`;
      if(!from||!to||!lat||!lng){distance.value='';routeKey='';display.textContent='Allow pickup GPS to calculate road distance';return;}
      if(key===routeKey&&Number(distance.value)>0)return;
      const mySeq=++seq;inFlight=true;distance.value='';display.textContent='Calculating road distance…';
      try{
        const res=await fetch('/api/ride-road-estimate',{method:'POST',headers:{'Content-Type':'application/json'},credentials:'same-origin',body:JSON.stringify({pickupLat:lat,pickupLng:lng,destination:to})});
        const result=await res.json();if(mySeq!==seq||!form.isConnected)return;
        if(!res.ok)throw Error(result.error||'Could not calculate route');
        distance.value=String(result.distanceKm);routeKey=key;
        display.textContent=`${result.distanceKm} km · ~${result.etaMinutes} min · ${result.destinationMatch}`;
        form.dispatchEvent(new Event('input',{bubbles:false}));
        void drawRoute(result.routeCoordinates);
      }catch(err){if(mySeq===seq&&form.isConnected){distance.value='';display.textContent=err.message||'Route unavailable';}}
      finally{if(mySeq===seq)inFlight=false;}
    };
    const schedule=()=>{clearTimeout(timer);distance.value='';routeKey='';mapBox.hidden=true;timer=setTimeout(update,750);};
    // blur avoids making requests for every keystroke.
    pickup.addEventListener('blur',schedule);drop.addEventListener('blur',schedule);
    drop.addEventListener('change',schedule);
    form.querySelector('.ride-use-gps')?.addEventListener('click',()=>setTimeout(schedule,1800));
    form.addEventListener('submit',e=>{
      if(Number(distance.value)>0&&!inFlight)return;
      e.preventDefault();e.stopImmediatePropagation();display.textContent='Road distance not ready. Allow GPS, enter destination and try again.';
      schedule();
    },true);
    if(drop.value&&form.elements.namedItem('pickupLat')?.value)schedule();
  }
  function captainMap(){
    if(!captain)return;
    const map=document.querySelector('.captain-idle-map');const root=document.querySelector('#staff-rides');
    if(!map||!root)return;
    const active=[...root.querySelectorAll('.ride-card')].some(card=>{
      const status=card.querySelector('.badge')?.textContent?.toLowerCase()||'';
      return /request sent|offered|accepted|arrived|in progress|finding captain|payment pending|completed/.test(status)
        ||!!card.querySelector('.ride-action[data-action="accept"],.ride-action[data-action="arrive"],.ride-action[data-action="start"],.ride-action[data-action="finish"],.ride-payment-form');
    });
    const incoming=!!root.querySelector('.ride-incoming-offer');
    map.classList.toggle('mr-map-hidden',active||incoming);
    if(active||incoming)map.hidden=true;
    // Underlying idleMap controller owns showing the map after the active ride closes.
  }
  function tabs(){
    if(!captain)return;
    const tab=document.querySelector('[data-captain-tab="rides"],.captain-bottom-nav [data-page="rides"]');
    if(!tab||!vehicle)return;
    const label=tab.querySelector('.mr-tab-icon')||tab.querySelector('span:first-child');
    if(label){if(label.textContent!==symbols[vehicle])label.textContent=symbols[vehicle]||'🚗';}
    else if(!tab.dataset.mrVehicleIcon){tab.dataset.mrVehicleIcon='1';tab.insertAdjacentHTML('afterbegin',`<span class="mr-vehicle-icon" aria-hidden="true">${symbols[vehicle]||'🚗'}</span>`);}
  }
  function addSafety(){
    const cards=[...document.querySelectorAll('.ride-card')];
    for(const card of cards){
      if(card.querySelector('.mr-safety-actions'))continue;
      const status=card.querySelector('.badge')?.textContent?.toLowerCase()||'';
      if(!/accepted|arrived|in progress|started/.test(status))continue;
      const strip=document.createElement('div');strip.className='mr-safety-actions';
      const sos=document.createElement('a');sos.href='tel:112';sos.className='mr-safety-link';sos.textContent='SOS 112';sos.setAttribute('aria-label','Call emergency number 112');
      const share=document.createElement('button');share.type='button';share.textContent='Share trip';share.className='mr-safety-link';
      share.addEventListener('click',()=>{
        const id=card.querySelector('h3')?.textContent?.split('·').pop()?.trim()||'';
        const content=`I am on a MoveRoute trip${id?' ('+id+')':''}. Please check in with me.`;
        if(navigator.share)navigator.share({title:'MoveRoute trip',text:content}).catch(()=>{});
        else if(navigator.clipboard?.writeText)navigator.clipboard.writeText(content).then(()=>{share.textContent='Copied';});
      });strip.append(sos,share);card.append(strip);
    }
  }
  function decorate(){
    document.querySelectorAll('#ride-book-form').forEach(enhanceForm);
    captainMap();tabs();addSafety();
  }
  let pending=false;const observer=new MutationObserver(()=>{if(pending)return;pending=true;requestAnimationFrame(()=>{pending=false;decorate();});});
  observer.observe(document.body,{subtree:true,childList:true});decorate();
})();
