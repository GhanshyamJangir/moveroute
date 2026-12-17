import {remainingRoad} from '/lib/route-progress.js';
import {loadLeaflet} from '/lib/captain-idle-map.js';

const colors={pickup:'#006645',drop:'#b25314',captain:'#142b43'};
let googleMapsPromise;
let googleDenied=false;
function loadGoogleMaps(key){
  if(window.google?.maps?.importLibrary)return Promise.resolve(window.google.maps);
  googleMapsPromise??=new Promise((resolve,reject)=>{
    const script=document.createElement('script');
    const callback='moverouteGoogleMapsReady';
    const previousAuthFailure=window.gm_authFailure;
    function fail(){
      googleDenied=true;
      clearTimeout(timeout);
      delete window[callback];
      script.remove();
      reject(new Error('Google Maps unavailable'));
    }
    const timeout=setTimeout(fail,12000);
    window.gm_authFailure=()=>{
      window.gm_authFailure=previousAuthFailure;
      fail();
      previousAuthFailure?.();
    };
    window[callback]=()=>{
      clearTimeout(timeout);
      delete window[callback];
      resolve(window.google.maps);
    };
    script.src='https://maps.googleapis.com/maps/api/js?'+new URLSearchParams({key,callback,loading:'async',v:'weekly'});
    script.async=true;
    script.onerror=fail;
    document.head.append(script);
  });
  return googleMapsPromise;
}

async function googleMap(canvas,key,center){
  const maps=await loadGoogleMaps(key);
  const {Map,OverlayView,Polyline}=await maps.importLibrary('maps');
  const map=new Map(canvas,{center,zoom:15,disableDefaultUI:true,zoomControl:false,gestureHandling:'cooperative'});
  const line=new Polyline({map,strokeColor:'#2563eb',strokeOpacity:.95,strokeWeight:5});
  class Pin extends OverlayView{
    constructor(kind){
      super();
      this.element=document.createElement('span');
      this.element.className='live-captain-map-pin live-captain-map-pin--'+kind;
      this.element.style.backgroundColor=colors[kind];
      this.element.textContent={captain:'🏍',pickup:'P',drop:'D'}[kind];
      this.element.title={captain:'Captain location',pickup:'Pickup',drop:'Drop-off'}[kind];
      this.element.setAttribute('role','img');
      this.element.setAttribute('aria-label',this.element.title);
    }
    onAdd(){this.getPanes().overlayLayer.append(this.element);}
    onRemove(){this.element.remove();}
    draw(){
      const pixel=this.getProjection()?.fromLatLngToDivPixel(this.location);
      if(pixel){this.element.style.left=pixel.x+'px';this.element.style.top=pixel.y+'px';}
    }
    move(location){
      this.location=new maps.LatLng(location);
      if(!this.getMap())this.setMap(map);
      else this.draw();
    }
  }
  const pins={captain:new Pin('captain'),pickup:new Pin('pickup'),drop:new Pin('drop')};
  return {
    move(kind,point){if(point)pins[kind].move(point);else pins[kind].setMap(null);},
    fit(points){
      const bounds=new maps.LatLngBounds();
      for(const point of points)bounds.extend(point);
      if(points.length===1||bounds.getNorthEast().equals(bounds.getSouthWest())){map.setCenter(points[0]);map.setZoom(16);}
      else map.fitBounds(bounds,44);
    },
    follow(point){if(!map.getBounds()?.contains(point))map.panTo(point);},
    draw(path){line.setPath(path||[]);},
    async route(origin,destination){
      const {Route}=await maps.importLibrary('routes');
      const {routes}=await Route.computeRoutes({origin,destination,travelMode:'DRIVING',fields:['path']});
      return routes?.[0]?.path?.map(point=>({lat:typeof point.lat==='function'?point.lat():point.lat,lng:typeof point.lng==='function'?point.lng():point.lng}));
    },
    destroy(){line.setMap(null);for(const pin of Object.values(pins))pin.setMap(null);maps.event.clearInstanceListeners(map);canvas.replaceChildren();}
  };
}

async function gpsMap(canvas,center){
  const L=await loadLeaflet();
  const map=L.map(canvas,{scrollWheelZoom:false,zoomControl:false}).setView(center,16);
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{
    attribution:'&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>',maxZoom:19
  }).addTo(map);
  let marker,stop;
  const line=L.polyline([],{color:'#2563eb',weight:5,opacity:.95}).addTo(map);
  const icon=L.divIcon({className:'live-captain-map-pin',html:'<span aria-hidden="true">🏍</span>',iconSize:[40,40],iconAnchor:[20,20]});
  return {
    move(kind,point){
      if(kind!=='captain')return;
      if(!point){marker?.remove();marker=null;}
      else if(marker)marker.setLatLng(point);
      else marker=L.marker(point,{icon,title:'Captain location',alt:'Captain location'}).addTo(map);
    },
    fit(points){if(points.length>1)map.fitBounds(points,{padding:[32,32],maxZoom:17});},
    follow(point){if(!map.getBounds().pad(-.18).contains(point))map.panTo(point);},
    draw(path){line.setLatLngs(path||[]);},
    stop(point,label){
      stop?.remove();
      stop=point?L.circleMarker(point,{radius:6,color:'#fff',weight:2,fillColor:'#2563eb',fillOpacity:1}).addTo(map).bindTooltip(label):null;
    },
    destroy(){map.remove();}
  };
}

export function liveCaptainMap(id,captain=false){
  return `<section class="live-captain-map" data-live-captain="${id}" aria-label="${captain?'Ride navigation map':'Live Captain location'}"><div data-live-map-canvas hidden></div><div class="live-trip-legend" data-live-map-legend hidden><span><b>P</b> Pickup</span><span><b>D</b> Drop-off</span></div><p data-live-map-status role="status">${captain?'Loading your route…':'Waiting for Captain’s GPS…'}</p></section>`;
}

const changed=(a,b)=>a?.lat!==b?.lat||a?.lng!==b?.lng;
function moveCaptain(state,point){
  cancelAnimationFrame(state.animation);
  if(!point||!state.position){
    state.position=point;
    state.map.move('captain',point);
    return;
  }
  if(!changed(state.position,point))return;
  const from=state.position,start=performance.now();
  function animate(now){
    const fraction=Math.min(1,(now-start)/750);
    state.position={lat:from.lat+(point.lat-from.lat)*fraction,lng:from.lng+(point.lng-from.lng)*fraction};
    state.map.move('captain',state.position);
    if(fraction<1)state.animation=requestAnimationFrame(animate);
  }
  state.animation=requestAnimationFrame(animate);
}

function paintRoad(state,point){
  if(!state.path||(!point&&state.progress))return;
  const remaining=remainingRoad(state.path,point,state.progress);
  state.progress=remaining.progress;
  state.map.draw(remaining.path);
}

function clearRoad(state){
  state.path=null;
  state.progress=0;
  state.map.draw(null);
  state.map.stop?.(null);
}

function updateRoute(host,state,trip,point){
  if(!state.map.route||(!point&&state.path&&state.route?.leg===trip.leg))return;
  const origin=point||trip.pickup;
  const target=point?trip[trip.leg]:trip.drop;
  const leg=point?trip.leg:'planned';
  const old=state.route;
  const newLeg=old?.leg!==leg||changed(old?.target,target);
  if(newLeg)clearRoad(state);
  if(!origin||!target||!changed(origin,target)){state.route=null;clearRoad(state);return;}
  if(!newLeg&&(old.pending||Date.now()-old.time<30000||(!old.failed&&!changed(old.origin,origin))))return;
  const request={leg,origin,target,time:Date.now(),pending:true};
  state.route=request;
  state.map.route(origin,target).then(path=>{
    if(state.route!==request||!host.isConnected)return;
    if(path?.length){state.path=path;state.progress=0;paintRoad(state,state.point);}
    request.failed=!path?.length;
  }).catch(()=>{request.failed=true;}).finally(()=>{
    request.pending=false;
    if(state.route===request&&host.isConnected)paintStatus(host,state,state.point);
  });
}

function paintStatus(host,state,point){
  const status=host.querySelector('[data-live-map-status]');
  const location=host.closest('.captain-app')?(point?'Your location':'Waiting for your location…'):point?'Captain location':'Waiting for Captain’s GPS…';
  status.textContent=location+(point&&(!state.path&&(state.route?.failed||state.roadUnavailable))?' · Road route unavailable':'');
}

export function mountLiveCaptainMaps(root){
  const mounted=new Map();
  const key=document.querySelector('meta[name="moveroute-maps-js-key"]')?.content;
  async function update(host,state){
    if(state.busy||Date.now()-state.lastUpdate<8000||!host.isConnected||host.getClientRects().length===0||document.hidden)return;
    state.busy=true;
    state.lastUpdate=Date.now();
    const canvas=host.querySelector('[data-live-map-canvas]');
    const status=host.querySelector('[data-live-map-status]');
    try{
      const query=new URLSearchParams({id:host.dataset.liveCaptain,map:'1'});
      if(state.map&&!state.map.route)query.set('road','1');
      const response=await fetch('/api/live-trip-position?'+query,{cache:'no-store',signal:AbortSignal.timeout(6500)});
      if(!response.ok)throw Error('Location unavailable');
      const {point,trip,road}=await response.json();
      if(!host.isConnected||state.disposed)return;
      if(!trip){
        dispose(state);
        mounted.delete(host);
        canvas.hidden=true;
        host.querySelector('[data-live-map-legend]').hidden=true;
        status.textContent='Live tracking is unavailable for this trip.';
        return;
      }
      if(googleDenied&&state.map?.route){
        clearRoad(state);
        state.map.destroy();
        cancelAnimationFrame(state.animation);
        state.map=null;
        state.position=null;
        state.route=null;
        host.querySelector('[data-live-map-legend]').hidden=true;
      }
      const center=point||trip.pickup||trip.drop;
      if(!state.map&&center&&((key&&!googleDenied)||point)){
        canvas.hidden=false;
        if(key&&!googleDenied)state.map=await googleMap(canvas,key,center).catch(()=>null);
        if(!state.map&&point)state.map=await gpsMap(canvas,point);
        if(state.disposed||!host.isConnected){state.map?.destroy();return;}
        canvas.hidden=!state.map;
        host.querySelector('[data-live-map-legend]').hidden=!state.map?.route;
      }
      canvas.hidden=!state.map;
      state.point=point;
      if(state.map){
        moveCaptain(state,point);
        if(state.map.route){
          const fitKey=[trip.leg,trip.pickup?.lat,trip.pickup?.lng,trip.drop?.lat,trip.drop?.lng].join(':');
          state.map.move('pickup',trip.pickup);
          state.map.move('drop',trip.drop);
          if(state.fitKey!==fitKey&&center){
            state.fitKey=fitKey;
            state.map.fit([point,trip.pickup,trip.drop].filter(Boolean));
          }else if(point)state.map.follow(point);
          updateRoute(host,state,trip,point);
        }else{
          if(state.fallbackLeg!==trip.leg){
            clearRoad(state);
            state.fallbackLeg=trip.leg;
            state.fallbackPathKey=null;
          }
          if(road?.path?.length){
            const key=JSON.stringify(road.path);
            if(state.fallbackPathKey!==key){
              const firstRoute=!state.path;
              state.fallbackPathKey=key;
              state.path=road.path;
              state.progress=0;
              state.map.stop(road.target,trip.leg==='pickup'?'Pickup':'Drop-off');
              if(firstRoute)state.map.fit([point,road.target].filter(Boolean));
            }
          }
          if(point&&state.path)state.map.follow(point);
          state.roadUnavailable=road===null;
        }
        paintRoad(state,point);
      }
      paintStatus(host,state,point);
    }catch{
      if(state.disposed||!host.isConnected)return;
      status.textContent='Live location temporarily unavailable.';
      state.point=null;
      if(state.map)moveCaptain(state,null);
    }finally{state.busy=false;}
  }
  function dispose(state){
    state.disposed=true;
    state.route=null;
    cancelAnimationFrame(state.animation);
    state.map?.destroy();
  }
  function refresh(){
    if(!root.isConnected){stop();return;}
    for(const [host,state] of mounted){
      if(host.isConnected)continue;
      dispose(state);
      mounted.delete(host);
    }
    for(const host of root.querySelectorAll('[data-live-captain]')){
      if(!mounted.has(host))mounted.set(host,{});
      void update(host,mounted.get(host));
    }
  }
  const timer=setInterval(refresh,8000);
  function resume(){
    if(document.hidden)return;
    for(const state of mounted.values())state.lastUpdate=0;
    refresh();
  }
  window.addEventListener('online',resume);
  document.addEventListener('visibilitychange',resume);
  function stop(){clearInterval(timer);window.removeEventListener('online',resume);document.removeEventListener('visibilitychange',resume);for(const state of mounted.values())dispose(state);mounted.clear();}
  window.addEventListener('pagehide',stop,{once:true});
  return {refresh,stop};
}
