const pinIcon='<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2a8 8 0 0 0-8 8c0 5.2 8 12 8 12s8-6.8 8-12a8 8 0 0 0-8-8Zm0 11a3 3 0 1 1 0-6 3 3 0 0 1 0 6Z"/></svg>';
export function placeField(name,label,placeholder){
  return `<div class="ride-place ride-place-${name}"><label class="ride-place-field">${pinIcon}<span><span class="ride-place-label">${label}</span><input name="${name}" placeholder="${placeholder}" minlength="5" maxlength="240" required autocomplete="off" role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="ride-${name}-places"></span></label><ul id="ride-${name}-places" class="ride-place-list" role="listbox" aria-label="${label} suggestions" hidden></ul></div>`;
}
export function mountRidePlaces(form){
  for(const name of ['pickup','drop']){
    const input=form.elements[name];
    const list=form.querySelector('#ride-'+name+'-places');
    const status=form.querySelector('.ride-place-status');
    let timer,request,options=[],active=-1;

    function close(){
      clearTimeout(timer);
      request?.abort();
      list.hidden=true;
      active=-1;
      input.setAttribute('aria-expanded','false');
      input.removeAttribute('aria-activedescendant');
    }
    function select(place){
      input.value=place.label;
      close();
      if(name==='pickup'){
        form.elements.pickupLat.value=place.lat;
        form.elements.pickupLng.value=place.lng;
        input.dataset.selectedPickup='true';
        form.querySelector('#ride-gps-status').textContent='Pickup selected';
      }else{
        input.dataset.placeLat=place.lat;
        input.dataset.placeLng=place.lng;
      }
      status.textContent='';
      input.dispatchEvent(new Event('change',{bubbles:true}));
    }
    function show(places){
      options=places;
      list.replaceChildren(...places.map((place,index)=>{
        const option=document.createElement('li');
        option.id=list.id+'-'+index;
        option.setAttribute('role','option');
        option.setAttribute('aria-selected','false');
        option.textContent=place.label;
        option.addEventListener('pointerdown',event=>event.preventDefault());
        option.addEventListener('click',()=>select(place));
        return option;
      }));
      list.hidden=!places.length;
      input.setAttribute('aria-expanded',String(places.length>0));
    }
    function search(){
      close();
      status.textContent='';
      const query=input.value.trim();
      if(query.length<3||document.activeElement!==input)return;
      timer=setTimeout(async()=>{
        const controller=new AbortController();
        request=controller;
        const params=new URLSearchParams({q:query});
        const lat=form.elements.pickupLat.value,lng=form.elements.pickupLng.value;
        if(lat&&lng){params.set('lat',lat);params.set('lng',lng);}
        try{
          const response=await fetch('/api/ride-road-estimate?'+params,{signal:controller.signal});
          const result=await response.json();
          if(!response.ok)throw new Error(result.error||'Location suggestions unavailable.');
          if(document.activeElement!==input||input.value.trim()!==query||controller.signal.aborted)return;
          show(result.places);
          if(!result.places.length)status.textContent='No Jaipur matches. Try a locality or select a point on the map.';
        }catch(error){
          if(!controller.signal.aborted&&document.activeElement===input)status.textContent=error.message;
        }
      },350);
    }
    form.addEventListener('moveroute:map-place',event=>{
      if(event.detail.name===name)select(event.detail.place);
    });
    input.addEventListener('input',()=>{
      if(input.dataset.selectedPickup){
        form.elements.pickupLat.value='';
        form.elements.pickupLng.value='';
        form.querySelector('#ride-gps-status').textContent='';
        delete input.dataset.selectedPickup;
      }
      delete input.dataset.placeLat;
      delete input.dataset.placeLng;
      search();
    });
    input.addEventListener('blur',()=>{close();status.textContent='';});
    input.addEventListener('keydown',event=>{
      if(event.key==='Escape'){close();return;}
      if(list.hidden)return;
      if(event.key==='Enter'&&active>=0){event.preventDefault();select(options[active]);return;}
      if(event.key!=='ArrowDown'&&event.key!=='ArrowUp')return;
      event.preventDefault();
      if(event.key==='ArrowDown')active=(active+1)%options.length;
      else active=active<=0?options.length-1:active-1;
      [...list.children].forEach((option,index)=>option.setAttribute('aria-selected',String(index===active)));
      input.setAttribute('aria-activedescendant',list.children[active].id);
      list.children[active].scrollIntoView({block:'nearest'});
    });
  }
}
