/* MR_CRISP_MAP_2026 */
/* Idle Captain map. No paid map key needed for pilot; OSM tile server use is
 * subject to https://operations.osmfoundation.org/policies/tiles/ .
 * This is NOT Google Maps. Open Google Maps for turn-by-turn navigation.
 */
let leafletPromise;
const valid=(lat,lng)=>Number.isFinite(lat)&&Number.isFinite(lng)&&Math.abs(lat)<=90&&Math.abs(lng)<=180;
export function loadLeaflet(){
  if(window.L)return Promise.resolve(window.L);
  if(leafletPromise)return leafletPromise;
  leafletPromise=new Promise((resolve,reject)=>{
    if(!document.querySelector('[data-mr-leaflet]')){
      const css=document.createElement('link');css.rel='stylesheet';css.href='https://unpkg.com/leaflet@1.9.4/dist/leaflet.css';css.dataset.mrLeaflet='1';document.head.append(css);
    }
    const script=document.createElement('script');script.src='https://unpkg.com/leaflet@1.9.4/dist/leaflet.js';script.async=true;
    script.onload=()=>window.L?resolve(window.L):reject(Error('Map unavailable'));
    script.onerror=()=>{leafletPromise=null;script.remove();reject(Error('Map library could not load'));};
    document.head.append(script);
  });
  return leafletPromise;
}
export function mountCaptainIdleMap(root){
  const workspace=root.querySelector('.ride-workspace');
  if(!workspace)return {update(){},location(){},destroy(){}};
  const panel=document.createElement('section');panel.className='captain-idle-map';panel.hidden=true;
  panel.innerHTML=`<div class="captain-map-head"><strong>Nearby map</strong><a href="https://www.google.com/maps" target="_blank" rel="noopener">Google Maps ↗</a></div>
    <div class="captain-map-canvas" aria-label="Map of your approximate current location"></div>
    <div class="captain-demand-key" hidden aria-label="Pickup demand in the last 7 days"><span>Pickup demand</span><span data-level="high">High</span><span data-level="medium">Medium</span><span data-level="low">Low</span></div>
    <p class="captain-map-caption">Loading map…</p>`;
  workspace.insertBefore(panel,workspace.querySelector('.ride-content'));
  const caption=panel.querySelector('.captain-map-caption');
  const canvas=panel.querySelector('.captain-map-canvas');
  const demandKey=panel.querySelector('.captain-demand-key');
  let map=null,leaflet=null,marker=null,zoneLayer=null,tripLayer=null,trip=null,tripKey='',active=false,ready=false,cacheLocation=null,lastDemand=0;
  function showTrip(){
    if(!map)return;
    const point=(lat,lng)=>lat!=null&&lng!=null&&valid(Number(lat),Number(lng))?[Number(lat),Number(lng)]:null;
    const pickup=point(trip?.pickup_lat,trip?.pickup_lng);
    const drop=point(trip?.drop_lat,trip?.drop_lng);
    const key=JSON.stringify([trip?.id,pickup,drop]);
    if(key===tripKey)return;
    tripKey=key;
    tripLayer.clearLayers();
    if(trip){zoneLayer.clearLayers();demandKey.hidden=true;}
    const points=[];
    for(const [p,color,label] of [[pickup,'#14825e','Pickup'],[drop,'#c67a04','Destination']]){
      if(!p)continue;
      points.push(p);
      leaflet.circleMarker(p,{radius:8,color:'#fff',weight:3,fillColor:color,fillOpacity:1}).addTo(tripLayer).bindPopup(label);
    }
    if(points.length>1)map.fitBounds(points,{padding:[24,24],maxZoom:15});
    else if(points.length)map.setView(points[0],15);
    else if(cacheLocation)map.setView([cacheLocation.lat,cacheLocation.lng],15);
    panel.querySelector('.captain-map-head a').href=trip
      ?'https://www.google.com/maps/dir/?api=1&origin='+encodeURIComponent(trip.pickup_address)+'&destination='+encodeURIComponent(trip.drop_address)
      :'https://www.google.com/maps';
    if(trip&&pickup){
      const params=new URLSearchParams({rideId:trip.id});
      fetch('/api/ride-road-estimate?'+params,{cache:'no-store'}).then(response=>response.ok?response.json():null).then(route=>{
        if(!map||key!==tripKey||route?.routeCoordinates?.length<2||!route?.routeCoordinates)return;
        const line=leaflet.polyline(route.routeCoordinates,{color:'#14825e',weight:5}).addTo(tripLayer);
        if(!drop)leaflet.circleMarker(route.routeCoordinates.at(-1),{radius:7,color:'#fff',weight:3,fillColor:'#c67a04',fillOpacity:1}).addTo(tripLayer).bindPopup('Estimated destination');
        map.fitBounds(line.getBounds(),{padding:[24,24],maxZoom:15});
      }).catch(()=>{});
    }
  }
  async function display(){
    if(!active||ready)return;
    ready=true;
    try{
      leaflet=await loadLeaflet();
      if(!active||!panel.isConnected)return;
      map=leaflet.map(canvas,{zoomControl:true,attributionControl:true}).setView(cacheLocation?[cacheLocation.lat,cacheLocation.lng]:[26.9124,75.7873],cacheLocation?16:13);
      leaflet.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{
        attribution:'&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap contributors</a>',maxZoom:19
      }).addTo(map);
      zoneLayer=leaflet.layerGroup().addTo(map);
      tripLayer=leaflet.layerGroup().addTo(map);
      if(cacheLocation)location(cacheLocation.lat,cacheLocation.lng);
      showTrip();
      caption.textContent='';
      await loadDemand();
      requestAnimationFrame(()=>map?.invalidateSize());
    }catch{caption.textContent='Map unavailable. Use Open Google Maps.';ready=false;}
  }
  async function loadDemand(){
    if(trip||!map||!zoneLayer||Date.now()-lastDemand<120000)return;
    lastDemand=Date.now();
    try{
      const res=await fetch('/api/captain-demand',{credentials:'same-origin',cache:'no-store'});
      if(!res.ok)throw Error('No data');
      const payload=await res.json();
      if(trip||!map)return;
      const zones=(payload.zones||[]).filter(z=>valid(Number(z.lat),Number(z.lng))&&Number(z.rides)>=3);
      demandKey.hidden=!zones.length;
      zoneLayer.clearLayers();
      const peak=Math.max(3,...zones.map(z=>z.rides));
      for(const z of zones){
        const ratio=z.rides/peak;
        const color=ratio>=.7?'#c93526':ratio>=.4?'#dc7900':'#c9a000';
        const lat=Number(z.lat),lng=Number(z.lng);
        leaflet.rectangle([[lat-.01,lng-.01],[lat+.01,lng+.01]],{color,weight:2,fillColor:color,fillOpacity:ratio>=.7?.34:.2})
          .bindPopup(`${z.rides} accepted or completed pickups in this area in the past 7 days`)
          .addTo(zoneLayer);
      }
      caption.textContent='';
    }catch{caption.textContent='Demand indicators temporarily unavailable.';}
  }
  function location(lat,lng){
    lat=Number(lat);lng=Number(lng);
    if(!valid(lat,lng))return;
    cacheLocation={lat,lng};
    if(!map||!leaflet)return;
    if(!marker){marker=leaflet.circleMarker([lat,lng],{radius:8,color:'#ffffff',weight:3,fillColor:'#176ce0',fillOpacity:1}).addTo(map).bindPopup('Your location');if(!trip)map.setView([lat,lng],16);}
    else marker.setLatLng([lat,lng]);
  }
  return {
    update(show,ride){active=Boolean(show);if(trip&&!ride)lastDemand=0;trip=ride;panel.hidden=!active;if(active){void display();if(map){showTrip();requestAnimationFrame(()=>map.invalidateSize());void loadDemand();}}},
    location,
    destroy(){map?.remove();map=null;panel.remove();}
  };
}
