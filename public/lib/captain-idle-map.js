import {localDemandZones,metersBetween} from '/lib/captain-demand-zones.js';
import {googleMap,googleDenied,recenterButton} from '/lib/google-trip-map.js';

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
  const panel=document.createElement('section');
  panel.className='captain-idle-map live-captain-map';
  panel.hidden=true;
  panel.innerHTML=`<div class="ride-map-frame"><div class="captain-map-canvas" data-live-map-canvas aria-label="Nearby map"></div>${recenterButton}</div>
    <div class="captain-demand-key" hidden aria-label="Pickup demand in the last 7 days"><span>Pickup demand</span><span data-level="high">High</span><span data-level="medium">Medium</span><span data-level="low">Low</span></div>
    <p class="captain-map-caption" role="status">Loading map…</p>`;
  workspace.insertBefore(panel,workspace.querySelector('.ride-content'));
  const canvas=panel.querySelector('.captain-map-canvas');
  const recenter=panel.querySelector('[data-live-recenter]');
  recenter.addEventListener('click',()=>{if(map&&position){map.recenter(position);centered=true;}});
  const caption=panel.querySelector('.captain-map-caption');
  const demandKey=panel.querySelector('.captain-demand-key');
  const defaultCenter={lat:26.9124,lng:75.7873};
  const key=document.querySelector('meta[name="moveroute-maps-js-key"]')?.content;
  let map,position,loading=false,lastDemand=0,centered=false,googleActive=false,demandZones=[],demandOrigin=null,demandLoading=false;
  async function leafletMap(center){
    const L=await loadLeaflet();
    const fallback=L.map(canvas,{scrollWheelZoom:false,zoomControl:false}).setView(center,position?16:13);
    let following=true;
    fallback.on('dragstart',()=>{following=false;});
    fallback.attributionControl.setPrefix(false);
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{
      attribution:'&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>',maxZoom:19
    }).addTo(fallback);
    const layer=L.layerGroup().addTo(fallback);
    const icon=L.divIcon({className:'live-captain-map-pin',html:'<span aria-hidden="true">🏍</span>',iconSize:[40,40],iconAnchor:[20,20]});
    let marker;
    return {
      move(kind,point){
        if(marker)marker.setLatLng(point);
        else marker=L.marker(point,{icon,title:'Captain location',alt:'Captain location'}).addTo(fallback);
      },
      fit([point]){fallback.setView(point,16);},
      recenter(point){following=true;fallback.setView(point,Math.max(fallback.getZoom(),16),{animate:false});},
      follow(point){if(following&&!fallback.getBounds().pad(-.18).contains(point))fallback.panTo(point);},
      drawDemand(zones){
        layer.clearLayers();
        for(const {lat,lng,radiusM,color,opacity} of zones)L.circle([lat,lng],
          {radius:radiusM,color,weight:2,fillColor:color,fillOpacity:opacity}).addTo(layer);
      },
      resize(){fallback.invalidateSize();},
      destroy(){fallback.remove();}
    };
  }
  async function display(){
    if(loading||map||panel.hidden)return;
    loading=true;
    try{
      const center=position||defaultCenter;
      if(key&&!googleDenied)map=await googleMap(canvas,key,center,position?16:13).catch(()=>null);
      googleActive=Boolean(map);
      if(!map)map=await leafletMap(center);
      if(!panel.isConnected){map.destroy();map=null;return;}
      if(position)location(position.lat,position.lng);
      caption.textContent='';
      void loadDemand();
    }catch{caption.textContent='Map temporarily unavailable.';}
    finally{loading=false;}
  }
  function drawDemand(){
    if(!map)return;
    const nearby=localDemandZones(demandZones,position);
    const peak=Math.max(3,...nearby.map(z=>z.rides));
    demandKey.hidden=!nearby.length;
    map.drawDemand(nearby.map(z=>{
      const ratio=z.rides/peak;
      return {...z,color:ratio>=.7?'#c93526':ratio>=.4?'#dc7900':'#c9a000',opacity:ratio>=.7?.34:.2};
    }));
  }
  async function loadDemand(){
    if(panel.hidden||!map||!position||demandLoading)return;
    if(Date.now()-lastDemand<120000&&demandOrigin&&metersBetween(demandOrigin,position)<500)return;
    demandLoading=true;
    lastDemand=Date.now();
    demandOrigin={...position};
    try{
      const response=await fetch('/api/captain-demand',{credentials:'same-origin',cache:'no-store'});
      if(!response.ok)return;
      const {zones=[]}=await response.json();
      if(!map||!panel.isConnected)return;
      demandZones=zones;
      drawDemand();
    }catch{/* The map and GPS marker work without pickup demand. */}
    finally{demandLoading=false;}
  }
  function location(lat,lng){
    lat=Number(lat);lng=Number(lng);
    if(!valid(lat,lng))return;
    position={lat,lng};
    if(!map)return;
    recenter.hidden=false;
    map.move('captain',position);
    if(centered)map.follow(position);
    else{map.fit([position]);centered=true;}
    drawDemand();
    void loadDemand();
  }
  return {
    update(show){
      panel.hidden=!show;
      if(!show)return;
      if(googleActive&&googleDenied){
        map?.destroy();
        map=null;
        googleActive=false;
        centered=false;
        recenter.hidden=true;
        lastDemand=0;
      }
      if(map){requestAnimationFrame(()=>map?.resize?.());void loadDemand();}
      else void display();
    },
    location,
    destroy(){map?.destroy();map=null;panel.remove();}
  };
}
