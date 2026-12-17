import {loadLeaflet} from '/lib/captain-idle-map.js';

export function liveCaptainMap(id){
  return `<section class="live-captain-map" data-live-captain="${id}" aria-label="Live Captain location"><div data-live-map-canvas hidden></div><p data-live-map-status role="status">Waiting for Captain’s GPS…</p></section>`;
}

export function mountLiveCaptainMaps(root){
  const mounted=new Map();
  async function update(host,state){
    if(state.busy||!host.isConnected||host.getClientRects().length===0||document.hidden)return;
    state.busy=true;
    const status=host.querySelector('[data-live-map-status]');
    const canvas=host.querySelector('[data-live-map-canvas]');
    try{
      const query=new URLSearchParams({id:host.dataset.liveCaptain});
      const response=await fetch('/api/live-trip-position?'+query,{cache:'no-store',signal:AbortSignal.timeout(6500)});
      if(!response.ok)throw Error('Location unavailable');
      const {point}=await response.json();
      if(!host.isConnected)return;
      if(!point){
        status.textContent='Waiting for Captain’s GPS…';
        if(state.marker){state.map.removeLayer(state.marker);state.marker=null;}
        cancelAnimationFrame(state.animation);
        return;
      }
      const location=[Number(point.lat),Number(point.lng)];
      if(!state.map){
        state.leaflet=await loadLeaflet();
        if(!host.isConnected)return;
        const L=state.leaflet;
        canvas.hidden=false;
        state.map=L.map(canvas,{scrollWheelZoom:false}).setView(location,16);
        L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{
          attribution:'&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>',maxZoom:19
        }).addTo(state.map);
      }
      const L=state.leaflet;
      if(!state.marker){
        const icon=L.divIcon({className:'live-captain-map-pin',html:'<span aria-hidden="true">🏍</span>',iconSize:[40,40],iconAnchor:[20,20]});
        state.marker=L.marker(location,{icon,title:'Captain location',alt:'Captain location'}).addTo(state.map);
      }else{
        const from=state.marker.getLatLng(),start=performance.now();
        cancelAnimationFrame(state.animation);
        const animate=now=>{
          const fraction=Math.min(1,(now-start)/700);
          state.marker?.setLatLng([from.lat+(location[0]-from.lat)*fraction,from.lng+(location[1]-from.lng)*fraction]);
          if(fraction<1)state.animation=requestAnimationFrame(animate);
        };
        state.animation=requestAnimationFrame(animate);
      }
      if(!state.map.getBounds().pad(-0.18).contains(location))state.map.panTo(location);
      status.textContent='Captain location · '+new Date(point.updatedAt).toLocaleTimeString('en-IN',{hour:'numeric',minute:'2-digit',second:'2-digit',timeZone:'Asia/Kolkata'});
    }catch{
      if(host.isConnected)status.textContent='Live location temporarily unavailable.';
      if(state.marker){state.map.removeLayer(state.marker);state.marker=null;}
      cancelAnimationFrame(state.animation);
    }finally{state.busy=false;}
  }
  const dispose=state=>{cancelAnimationFrame(state.animation);state.map?.remove();};
  function refresh(){
    if(!root.isConnected){stop();return;}
    for(const [host,state] of mounted){
      if(host.isConnected)continue;
      dispose(state);mounted.delete(host);
    }
    for(const host of root.querySelectorAll('[data-live-captain]')){
      if(!mounted.has(host))mounted.set(host,{});
      void update(host,mounted.get(host));
    }
  }
  const timer=setInterval(refresh,8000);
  function stop(){clearInterval(timer);for(const state of mounted.values())dispose(state);mounted.clear();}
  window.addEventListener('pagehide',stop,{once:true});
  return {refresh,stop};
}
