import {searchJaipurPlaces} from '/lib/jaipur-place-catalog.js';

const pinIcon='<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2a8 8 0 0 0-8 8c0 5.2 8 12 8 12s8-6.8 8-12a8 8 0 0 0-8-8Zm0 11a3 3 0 1 1 0-6 3 3 0 0 1 0 6Z"/></svg>';

export function placeField(name,label,placeholder){
  return `<div class="ride-place ride-place-${name}"><input type="hidden" name="${name}"><button type="button" class="ride-place-trigger" data-place-trigger="${name}" aria-haspopup="dialog">${pinIcon}<span><small>${label}</small><strong data-place-value data-placeholder="${placeholder}">${placeholder}</strong></span><span aria-hidden="true">›</span></button></div>`;
}

export function mountRidePlaces(form){
  const dialog=document.createElement('dialog');
  dialog.className='jaipur-address-search';
  const titleId=form.id+'-address-title',resultsId=form.id+'-address-results';
  dialog.setAttribute('aria-labelledby',titleId);
  dialog.innerHTML='<div class="jaipur-address-panel"><header><button type="button" data-address-back aria-label="Back">‹</button><h2 id="jaipur-address-title"></h2></header><label><span class="sr-only">Search Jaipur address</span><input type="search" data-address-query placeholder="Area, landmark or address" maxlength="120" autocomplete="off" role="combobox" aria-autocomplete="list" aria-controls="jaipur-address-results" aria-expanded="true"></label><button type="button" data-address-map>Choose on Jaipur map</button><p data-address-status role="status"></p><ul id="jaipur-address-results" role="listbox" aria-label="Jaipur addresses"></ul><small>Map data © OpenStreetMap contributors</small></div>';
  form.append(dialog);
  const search=dialog.querySelector('[data-address-query]');
  dialog.querySelector('h2').id=titleId;
  const results=dialog.querySelector('#jaipur-address-results');
  results.id=resultsId;
  search.setAttribute('aria-controls',resultsId);
  const status=dialog.querySelector('[data-address-status]');
  let field='',timer,request,options=[],active=-1;

  function sync(name){
    const label=form.querySelector('[data-place-trigger="'+name+'"] [data-place-value]');
    label.textContent=form.elements[name].value||label.dataset.placeholder;
  }
  function close(){
    clearTimeout(timer);
    request?.abort();
    if(dialog.open)dialog.close();
  }
  function select(name,place){
    const input=form.elements[name];
    input.value=place.label;
    if(name==='pickup'){
      form.elements.pickupLat.value=place.lat;
      form.elements.pickupLng.value=place.lng;
    }else{
      input.dataset.placeLat=place.lat;
      input.dataset.placeLng=place.lng;
    }
    close();
    input.dispatchEvent(new Event('change',{bubbles:true}));
  }
  function show(places){
    options=places;
    active=-1;
    search.removeAttribute('aria-activedescendant');
    results.replaceChildren(...places.map((place,index)=>{
      const row=document.createElement('li');
      row.id=resultsId+'-'+index;
      row.setAttribute('role','option');
      row.setAttribute('aria-selected','false');
      const name=document.createElement('strong'),area=document.createElement('small');
      name.textContent=place.name||place.label.split(',')[0];
      area.textContent=place.label===name.textContent?'Jaipur':place.label;
      row.append(name,area);
      row.addEventListener('click',()=>select(field,place));
      return row;
    }));
  }
  function runSearch(){
    clearTimeout(timer);
    request?.abort();
    const q=search.value.trim(),local=searchJaipurPlaces(q);
    show(local);
    status.textContent=q.length<2?'Popular Jaipur locations':local.length?'':'Searching Jaipur…';
    if(q.length<3)return;
    timer=setTimeout(async()=>{
      const controller=new AbortController();
      request=controller;
      try{
        const params=new URLSearchParams({q});
        const lat=form.elements.pickupLat.value,lng=form.elements.pickupLng.value;
        if(lat&&lng){params.set('lat',lat);params.set('lng',lng);}
        const response=await fetch('/api/ride-road-estimate?'+params,{signal:controller.signal});
        const data=await response.json();
        if(!response.ok)throw Error(data.error);
        if(!dialog.open||controller.signal.aborted||search.value.trim()!==q)return;
        const unique=new Map();
        for(const place of [...local,...data.places]){
          const key=(place.name||place.label.split(',')[0]).trim().toLowerCase();
          if(!unique.has(key))unique.set(key,place);
        }
        show([...unique.values()].slice(0,12));
        status.textContent=options.length?'':'No Jaipur matches. Add a nearby landmark or choose on the map.';
      }catch{
        if(!controller.signal.aborted&&dialog.open){
          status.textContent=local.length?'Showing Jaipur locations saved in the app.':'Search is unavailable. Choose a point on the Jaipur map.';
        }
      }
    },220);
  }
  function open(name,value=''){
    field=name;
    dialog.querySelector('h2').textContent=name==='pickup'?'Set pickup':'Set destination';
    search.value=value;
    if(!dialog.open)dialog.showModal();
    search.focus();
    search.setSelectionRange(search.value.length,search.value.length);
    runSearch();
  }

  for(const name of ['pickup','drop']){
    const button=form.querySelector('[data-place-trigger="'+name+'"]');
    button.addEventListener('click',()=>open(name));
    form.elements[name].addEventListener('change',()=>sync(name));
  }
  form.addEventListener('moveroute:search-place',event=>open(event.detail.name,event.detail.query));
  form.addEventListener('moveroute:map-place',event=>select(event.detail.name,event.detail.place));
  dialog.addEventListener('cancel',event=>{event.preventDefault();close();});
  dialog.querySelector('[data-address-back]').addEventListener('click',close);
  dialog.querySelector('[data-address-map]').addEventListener('click',()=>{
    close();
    const button=form.querySelector('[data-pin="'+field+'"]');
    if(button?.getAttribute('aria-pressed')!=='true')button?.click();
    button?.scrollIntoView({block:'center'});
  });
  search.addEventListener('input',event=>{event.stopPropagation();runSearch();});
  search.addEventListener('keydown',event=>{
    if(event.key==='Enter'){
      event.preventDefault();
      if(active>=0)select(field,options[active]);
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
