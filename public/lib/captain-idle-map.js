/* Idle Captain map. No paid map key needed for pilot; OSM tile server use is
 * subject to https://operations.osmfoundation.org/policies/tiles/ .
 * This is NOT Google Maps. Open Google Maps for turn-by-turn navigation.
 */
let leafletPromise;
const valid=(lat,lng)=>Number.isFinite(lat)&&Number.isFinite(lng)&&Math.abs(lat)<=90&&Math.abs(lng)<=180;
function loadLeaflet(){
  if(window.L)return Promise.resolve(window.L);
  if(leafletPromise)return leafletPromise;
  leafletPromise=new Promise((resolve,reject)=>{
    if(!document.querySelector('[data-mr-leaflet]')){
      const css=document.createElement('link');css.rel='stylesheet';css.href='https://unpkg.com/leaflet@1.9.4/dist/leaflet.css';css.dataset.mrLeaflet='1';document.head.append(css);
    }
    const script=document.createElement('script');script.src='https://unpkg.com/leaflet@1.9.4/dist/leaflet.js';script.async=true;
    script.onload=()=>window.L?resolve(window.L):reject(Error('Map unavailable'));
    script.onerror=()=>reject(Error('Map library could not load'));
    document.head.append(script);
  });
  return leafletPromise;
}
export function mountCaptainIdleMap(root){
  const workspace=root.querySelector('.ride-workspace');
  if(!workspace)return {update(){},location(){},destroy(){}};
  const panel=document.createElement('section');panel.className='captain-idle-map';panel.hidden=true;
  panel.innerHTML=`<div class="captain-map-head"><strong>Nearby map</strong><a href="https://www.google.com/maps" target="_blank" rel="noopener">Open Google Maps</a></div>
    <div class="captain-map-canvas" aria-label="Map of your approximate current location"></div>
    <p class="captain-map-caption">Loading map…</p>`;
  workspace.insertBefore(panel,workspace.querySelector('.ride-content'));
  const caption=panel.querySelector('.captain-map-caption');
  const canvas=panel.querySelector('.captain-map-canvas');
  let map=null,leaflet=null,marker=null,zoneLayer=null,active=false,ready=false,cacheLocation=null,lastDemand=0;
  async function display(){
    if(!active||ready)return;
    ready=true;
    try{
      leaflet=await loadLeaflet();
      if(!active||!panel.isConnected)return;
      map=leaflet.map(canvas,{zoomControl:true,attributionControl:true}).setView([26.9124,75.7873],12);
      leaflet.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{
        attribution:'&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap contributors</a>',maxZoom:18
      }).addTo(map);
      zoneLayer=leaflet.layerGroup().addTo(map);
      if(cacheLocation)location(cacheLocation.lat,cacheLocation.lng);
      caption.textContent='Location on · Showing observed pickup demand (last 7 days).';
      await loadDemand();
      requestAnimationFrame(()=>map?.invalidateSize());
    }catch{caption.textContent='Map unavailable. Use Open Google Maps.';ready=false;}
  }
  async function loadDemand(){
    if(!map||!zoneLayer||Date.now()-lastDemand<120000)return;
    lastDemand=Date.now();
    try{
      const res=await fetch('/api/captain-demand',{credentials:'same-origin',cache:'no-store'});
      if(!res.ok)throw Error('No data');
      const payload=await res.json();
      const zones=(payload.zones||[]).filter(z=>valid(Number(z.lat),Number(z.lng))&&Number(z.rides)>=3);
      zoneLayer.clearLayers();
      const peak=Math.max(3,...zones.map(z=>z.rides));
      for(const z of zones){
        const ratio=z.rides/peak;
        const color=ratio>=.7?'#db5337':ratio>=.4?'#ec9e30':'#e5c95f';
        leaflet.circle([z.lat,z.lng],{radius:850,color,weight:2,fillColor:color,fillOpacity:.27})
          .bindPopup(`${z.rides} completed or accepted pickup requests here in the past 7 days`)
          .addTo(zoneLayer);
      }
      caption.textContent=zones.length?'Colour circles = past 7-day pickups (3+ per area), not a future-demand guarantee.':'No verified high-demand zones yet. Map shows your location.';
    }catch{caption.textContent='Demand indicators temporarily unavailable.';}
  }
  function location(lat,lng){
    lat=Number(lat);lng=Number(lng);
    if(!valid(lat,lng))return;
    cacheLocation={lat,lng};
    if(!map||!leaflet)return;
    if(!marker){marker=leaflet.circleMarker([lat,lng],{radius:8,color:'#ffffff',weight:3,fillColor:'#176ce0',fillOpacity:1}).addTo(map).bindPopup('Your location');map.setView([lat,lng],13);}
    else marker.setLatLng([lat,lng]);
  }
  return {
    update(show){active=Boolean(show);panel.hidden=!active;if(active){void display();if(map){requestAnimationFrame(()=>map.invalidateSize());void loadDemand();}}},
    location,
    destroy(){map?.remove();map=null;panel.remove();}
  };
}
