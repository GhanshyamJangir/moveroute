import {remainingRoad} from '/lib/route-progress.js';
import {loadLeaflet} from '/lib/captain-idle-map.js';

import {googleMap,googleDenied} from '/lib/google-trip-map.js';

async function gpsMap(canvas,center){
  const L=await loadLeaflet();
  const map=L.map(canvas,{scrollWheelZoom:false,zoomControl:false}).setView(center,16);
  let following=true;
  map.on('dragstart',()=>{following=false;});
  map.attributionControl.setPrefix(false);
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
    fit(points){if(points.length>1)map.fitBounds(points,{padding:[44,44],maxZoom:17});else if(points.length)map.setView(points[0],17);},
    recenter(points){if(points.length){following=true;this.fit(points);}},
    follow(point){if(following)map.panTo(point);},
    draw(path){line.setLatLngs(path||[]);},
    stop(point,label){
      stop?.remove();
      stop=point?L.circleMarker(point,{radius:6,color:'#fff',weight:2,fillColor:'#2563eb',fillOpacity:1}).addTo(map).bindTooltip(label):null;
    },
    destroy(){map.remove();}
  };
}

export function liveCaptainMap(id,captain=false){
  return `<section class="live-captain-map" data-live-captain="${id}" aria-label="${captain?'Ride navigation map':'Live Captain location'}"><div class="ride-map-frame"><div data-live-map-canvas hidden></div><button type="button" class="ride-map-recenter" data-live-recenter aria-label="Recenter live ride map" title="Recenter" hidden><svg width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2" fill="currentColor"/><path d="M12 2v3m0 14v3M2 12h3m14 0h3"/></svg></button></div><div class="live-trip-legend" data-live-map-legend hidden><span><b>P</b> Pickup</span><span><b>D</b> Drop-off</span></div><p data-live-map-status role="status">${captain?'Loading your route…':'Connecting to Captain’s live location…'}</p></section>`;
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
  const location=host.closest('.captain-app')?(point?'Your location':'Waiting for your location…'):point?'Captain location':'Connecting to Captain’s live location…';
  status.textContent=location+(!point&&state.path&&state.fallbackLeg?.startsWith('planned:')?' · Planned trip route':
    point&&(!state.path&&(state.route?.failed||state.roadUnavailable))?' · Road route unavailable':'');
}

export function mountLiveCaptainMaps(root){
  const mounted=new Map();
  const key=document.querySelector('meta[name="moveroute-maps-js-key"]')?.content;
  function refreshRoad(host,state,trip,planned){
    const target=trip[trip.leg];
    const roadKey=[planned?'planned':trip.leg,target?.lat,target?.lng].join(':');
    if(state.roadRequest||Date.now()-(state.roadRequestedAt||0)<8000)return;
    const controller=new AbortController();
    state.roadRequest=controller;
    state.roadRequestedAt=Date.now();
    const query=new URLSearchParams({id:host.dataset.liveCaptain,map:'1',road:'1'});
    const timeout=setTimeout(()=>controller.abort(),7200);
    fetch('/api/live-trip-position?'+query,{cache:'no-store',signal:controller.signal})
      .then(response=>response.ok?response.json():null)
      .then(async data=>{
        if(controller.signal.aborted||state.disposed||!host.isConnected||state.map?.route||state.fallbackLeg!==roadKey)return;
        if(!data?.trip||data.trip.leg!==trip.leg)return;
        const road=data.road;
        state.roadUnavailable=!road?.path?.length;
        if(road?.path?.length&&road.planned===planned){
          if(!state.map){
            const canvas=host.querySelector('[data-live-map-canvas]');
            canvas.hidden=false;
            const map=await gpsMap(canvas,road.path[0]);
            if(controller.signal.aborted||state.disposed||state.fallbackLeg!==roadKey){map.destroy();return;}
            state.map=map;
            map.move('captain',state.point);
            if(state.cameraPoints?.length)map.recenter(state.cameraPoints);
            host.querySelector('[data-live-recenter]').hidden=false;
          }
          const key=JSON.stringify(road.path);
          if(state.fallbackPathKey!==key){
            const firstRoute=!state.path;
            state.fallbackPathKey=key;
            state.path=road.path;
            state.progress=0;
            state.map.stop(road.target,trip.leg==='pickup'?'Pickup':'Drop-off');
            if(firstRoute&&!state.cameraPoints?.length)state.map.recenter([state.point,road.target].filter(Boolean));
          }
          paintRoad(state,state.point);
        }
        paintStatus(host,state,state.point);
      }).catch(()=>{
        if(controller.signal.aborted||state.disposed||!host.isConnected||state.fallbackLeg!==roadKey)return;
        state.roadUnavailable=true;
        paintStatus(host,state,state.point);
      }).finally(()=>{
        clearTimeout(timeout);
        if(state.roadRequest===controller)state.roadRequest=null;
      });
  }

  async function update(host,state){
    if(state.busy||Date.now()-state.lastUpdate<8000||!host.isConnected||host.getClientRects().length===0||document.hidden)return;
    state.busy=true;
    state.lastUpdate=Date.now();
    const canvas=host.querySelector('[data-live-map-canvas]');
    const status=host.querySelector('[data-live-map-status]');
    try{
      const query=new URLSearchParams({id:host.dataset.liveCaptain,map:'1'});
      const response=await fetch('/api/live-trip-position?'+query,{cache:'no-store',signal:AbortSignal.timeout(6500)});
      if(!response.ok)throw Error('Location unavailable');
      const {point,trip}=await response.json();
      if(!host.isConnected||state.disposed)return;
      if(!trip){
        dispose(state);
        mounted.delete(host);
        canvas.hidden=true;
        host.querySelector('[data-live-recenter]').hidden=true;
        host.querySelector('[data-live-map-legend]').hidden=true;
        status.textContent='Live tracking is unavailable for this trip.';
        return;
      }
      if((googleDenied||state.route?.failed)&&point&&state.map?.route&&!state.path){
        clearRoad(state);
        state.map.destroy();
        cancelAnimationFrame(state.animation);
        state.map=null;
        state.position=null;
        state.route=null;
        state.useRoadFallback=true;
        host.querySelector('[data-live-map-legend]').hidden=true;
      }
      const center=point||trip.pickup||trip.drop;
      if(!state.map&&!state.roadRequest&&center&&((key&&!googleDenied)||point)){
        canvas.hidden=false;
        if(key&&!googleDenied&&!state.useRoadFallback)state.map=await googleMap(canvas,key,center).catch(()=>null);
        if(!state.map&&point)state.map=await gpsMap(canvas,point);
        if(state.disposed||!host.isConnected){state.map?.destroy();return;}
        canvas.hidden=!state.map;
        host.querySelector('[data-live-map-legend]').hidden=!state.map?.route;
      }
      canvas.hidden=!state.map;
      state.point=point;
      if(state.map)moveCaptain(state,point);
      const target=trip[trip.leg];
      const fitKey=[trip.leg,target?.lat,target?.lng,Boolean(point)].join(':');
      state.cameraPoints=(point?[point,target]:[trip.pickup,target]).filter(Boolean);
      host.querySelector('[data-live-recenter]').hidden=!state.map;
      if(state.map&&state.fitKey!==fitKey&&state.cameraPoints.length){
        state.fitKey=fitKey;
        state.map.recenter(state.cameraPoints);
      }else if(point&&changed(state.lastFollow,point))state.map?.follow(point);
      state.lastFollow=point;
      if(state.map?.route){
        state.map.move('pickup',trip.leg==='pickup'?trip.pickup:null);
        state.map.move('drop',trip.leg==='drop'?trip.drop:null);
        updateRoute(host,state,trip,point);
      }else{
        const planned=!point;
        const roadKey=[planned?'planned':trip.leg,target?.lat,target?.lng].join(':');
        if(state.fallbackLeg!==roadKey){
          if(state.map)clearRoad(state);
          state.fallbackLeg=roadKey;
          state.fallbackPathKey=null;
          state.roadUnavailable=false;
          state.roadRequestedAt=0;
          state.roadRequest?.abort();
          state.roadRequest=null;
        }
        refreshRoad(host,state,trip,planned);

      }
      if(state.map)paintRoad(state,point);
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
    state.roadRequest?.abort();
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
  function recenter(event){
    const host=event.target.closest('[data-live-recenter]')?.closest('[data-live-captain]');
    const state=mounted.get(host);
    if(state?.map&&state.cameraPoints?.length)state.map.recenter(state.cameraPoints);
  }
  root.addEventListener('click',recenter);
  const timer=setInterval(refresh,8000);
  function resume(){
    if(document.hidden)return;
    for(const state of mounted.values())state.lastUpdate=0;
    refresh();
  }
  window.addEventListener('online',resume);
  document.addEventListener('visibilitychange',resume);
  function stop(){clearInterval(timer);root.removeEventListener('click',recenter);window.removeEventListener('online',resume);document.removeEventListener('visibilitychange',resume);for(const state of mounted.values())dispose(state);mounted.clear();}
  window.addEventListener('pagehide',stop,{once:true});
  return {refresh,stop};
}
