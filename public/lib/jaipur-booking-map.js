import {loadLeaflet} from '/lib/captain-idle-map.js';
import {JAIPUR_BOUNDS,inJaipur} from '/lib/jaipur-zone.js';

export function mountJaipurBookingMap(host,form){
  host.classList.add('jaipur-booking-map');
  host.innerHTML='<div class="jaipur-map-controls"><strong>Jaipur service map</strong><button type="button" data-pin="pickup" aria-pressed="false">Set pickup</button><button type="button" data-pin="drop" aria-pressed="false">Set drop</button></div><div class="jaipur-map-canvas" role="region" aria-label="Jaipur map"></div><p class="jaipur-map-status" role="status"></p>';
  const canvas=host.querySelector('.jaipur-map-canvas'),status=host.querySelector('.jaipur-map-status');
  const buttons=[...host.querySelectorAll('[data-pin]')];
  let map,L,layer,mode='',route=[];
  function draw(){
    if(!map||!host.isConnected)return;
    layer.clearLayers();
    const pickup=[form.elements.pickupLat.value,form.elements.pickupLng.value];
    const drop=[form.elements.drop.dataset.placeLat,form.elements.drop.dataset.placeLng];
    const points=[];
    if(route.length>1)L.polyline(route,{color:'#227bf2',weight:4}).addTo(layer);
    for(const [point,color] of [[pickup,'#147d61'],[drop,'#bf7610']]){
      if(!inJaipur(...point))continue;
      const coordinates=point.map(Number);
      points.push(coordinates);
      L.circleMarker(coordinates,{radius:8,color:'#fff',weight:3,fillColor:color,fillOpacity:1}).addTo(layer);
    }
    if(route.length>1)map.fitBounds(route,{padding:[22,22],maxZoom:15});
    else if(points.length>1)map.fitBounds(points,{padding:[22,22],maxZoom:15});
    else if(points.length)map.setView(points[0],15);
  }
  for(const button of buttons)button.addEventListener('click',()=>{
    mode=mode===button.dataset.pin?'':button.dataset.pin;
    for(const candidate of buttons)candidate.setAttribute('aria-pressed',String(candidate.dataset.pin===mode));
    status.textContent=mode==='pickup'?'Tap your pickup point on the map.':mode==='drop'?'Tap your drop point on the map.':'';
  });
  loadLeaflet().then(leaflet=>{
    if(!host.isConnected)return;
    L=leaflet;
    map=L.map(canvas,{maxBounds:JAIPUR_BOUNDS,maxBoundsViscosity:1,zoomControl:false,minZoom:10,scrollWheelZoom:false}).fitBounds(JAIPUR_BOUNDS);
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>'}).addTo(map);
    layer=L.layerGroup().addTo(map);
    map.on('click',event=>{
      if(!mode)return;
      const lat=event.latlng.lat.toFixed(6),lng=event.latlng.lng.toFixed(6);
      if(!inJaipur(lat,lng)){status.textContent='Select a point within the Jaipur service map.';return;}
      form.dispatchEvent(new CustomEvent('moveroute:map-place',{detail:{name:mode,place:{label:lat+', '+lng,lat,lng}}}));
      mode='';
      for(const button of buttons)button.setAttribute('aria-pressed','false');
      status.textContent='';
    });
    const observer=new ResizeObserver(()=>{if(host.isConnected)map.invalidateSize();else observer.disconnect();});
    observer.observe(canvas);
    draw();
  }).catch(()=>{status.textContent='Map unavailable. Search for a Jaipur address.';});
  return points=>{route=Array.isArray(points)?points:[];draw();};
}
