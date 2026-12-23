import {googleMap,googleDenied} from '/lib/google-trip-map.js';
import {loadLeaflet} from '/lib/captain-idle-map.js';
import {searchGeometry,searchProgress} from '/lib/ride-search-visual.js';
const states=new WeakMap();
let activeHost=null;
function destroy(host){
  const state=states.get(host);
  if(state){state.removed=true;state.map?.destroy();states.delete(host);}
}
async function leaflet(canvas,center){
  const L=await loadLeaflet();
  const map=L.map(canvas,{scrollWheelZoom:false,zoomControl:false}).setView(center,15);
  map.attributionControl.setPrefix(false);
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{
    attribution:'&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',maxZoom:19
  }).addTo(map);
  L.circleMarker(center,{radius:7,color:'#fff',weight:2,fillColor:'#08684c',fillOpacity:1}).addTo(map);
  const group=L.layerGroup().addTo(map);
  return {
    drawSearchCells(cells){group.clearLayers();for(const cell of cells)L.polygon(cell,{color:'#3679c8',weight:1.25,fillColor:'#438de4',fillOpacity:.20,interactive:false}).addTo(group);},
    fit(bounds){map.invalidateSize();map.fitBounds(bounds.map(p=>[p.lat,p.lng]),{padding:[16,16],animate:false});},
    destroy(){map.remove();}
  };
}
function update(state){
  if(!state.map||state.radius===state.painted)return;
  const {cells,bounds}=searchGeometry(state.center,state.radius);
  state.map.drawSearchCells(cells);
  state.map.fit(bounds);
  state.painted=state.radius;
}
export function updateRideSearchMap(view,ride){
  const host=ride?view.querySelector('[data-ride-search-map]'):null;
  if(activeHost&&activeHost!==host){destroy(activeHost);activeHost=null;}
  if(!host||!ride)return;
  activeHost=host;
  const center={lat:Number(ride.pickup_lat),lng:Number(ride.pickup_lng)};
  if(!Number.isFinite(center.lat)||!Number.isFinite(center.lng)||Math.abs(center.lat)>90||Math.abs(center.lng)>180)return;
  const radius=searchProgress(ride).radius;
  host.querySelector('[data-search-radius]').textContent=radius<1000?radius+' m':(radius/1000)+' km';
  let state=states.get(host);
  if(state){state.radius=radius;update(state);return;}
  state={center,radius,painted:0,map:null,removed:false};
  states.set(host,state);
  const canvas=host.querySelector('[data-search-map-canvas]');
  const key=document.querySelector('meta[name="moveroute-maps-js-key"]')?.content;
  (async()=>{
    let map;
    if(key&&!googleDenied)map=await googleMap(canvas,key,center,15).catch(()=>null);
    if(!map)map=await leaflet(canvas,center);
    if(state.removed||!host.isConnected){map.destroy();return;}
    state.map=map;
    map.move?.('pickup',center);
    update(state);
  })().catch(()=>{
    if(!state.removed&&host.isConnected){canvas.classList.add('ride-search-map-unavailable');canvas.textContent='Map unavailable';states.delete(host);}
  });
}
