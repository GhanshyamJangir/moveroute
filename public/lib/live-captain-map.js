import {remainingRoad} from '/lib/route-progress.js';
import {loadLeaflet} from '/lib/captain-idle-map.js';

import {recentCaptainPosition} from '/lib/captain-location.js';
import {googleMap,googleDenied,recenterButton} from '/lib/google-trip-map.js';

const captainNavigationZoom=19;

async function gpsMap(canvas,center,zoom=16){
  const L=await loadLeaflet();
  const map=L.map(canvas,{scrollWheelZoom:false,zoomControl:false}).setView(center,zoom);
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
    recenter(point,minimumZoom=16){following=true;map.setView(point,Math.max(map.getZoom(),minimumZoom),{animate:false});},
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
  return `<section class="live-captain-map" data-live-captain="${id}" ${captain?'data-local-captain':''} aria-label="${captain?'Ride navigation map':'Live Captain location'}"><div class="ride-map-frame"><div data-live-map-canvas hidden></div>${recenterButton}</div><div class="live-trip-legend" data-live-map-legend hidden><span><b>P</b> Pickup</span><span><b>D</b> Drop-off</span></div><p data-live-map-status role="status">${captain?'Loading your route…':'Connecting to Captain’s live location…'}</p></section>`;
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
  if(newLeg){clearRoad(state);delete host.dataset.routeEta;}
  if(!origin||!target||!changed(origin,target)){state.route=null;clearRoad(state);delete host.dataset.routeEta;return;}
  const customerLive=Boolean(point)&&!host.hasAttribute('data-local-captain');
  if(!newLeg&&(old.pending||Date.now()-old.time<30000||(!customerLive&&!old.failed&&!changed(old.origin,origin))))return;
  const request={leg,origin,target,time:Date.now(),pending:true};
  state.route=request;
  const report=customerLive?estimate=>{
    if(state.route!==request||state.disposed||!host.isConnected||!state.point)return;
    host.dataset.routeEta=JSON.stringify({...estimate,leg,target,time:Date.now()});
    host.dispatchEvent?.(new Event('moveroute:route-eta',{bubbles:true}));
  }:undefined;
  state.map.route(origin,target,report).then(path=>{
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
  const location=host.hasAttribute('data-local-captain')?(point?'Your location':'Waiting for your location…'):point?'Captain location':'Connecting to Captain’s live location…';
  status.textContent=location+(!point&&state.path&&state.fallbackLeg?.startsWith('planned:')?' · Planned trip route':
    point&&(!state.path&&(state.route?.failed||state.roadUnavailable))?' · Road route unavailable':'');
}

function frameCamera(state,local){
  if(local&&state.point)state.map.recenter(state.point,captainNavigationZoom);
  else if(state.cameraPoints?.length)state.map.fit(state.cameraPoints);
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
            const captainPoint=host.hasAttribute('data-local-captain')&&state.point;
            const map=await gpsMap(canvas,captainPoint||road.path[0],captainPoint?captainNavigationZoom:16);
            if(controller.signal.aborted||state.disposed||state.fallbackLeg!==roadKey){map.destroy();return;}
            state.map=map;
            map.move('captain',state.point);
            frameCamera(state,host.hasAttribute('data-local-captain'));
            host.querySelector('[data-live-recenter]').hidden=false;
          }
          const key=JSON.stringify(road.path);
          if(state.fallbackPathKey!==key){
            const firstRoute=!state.path;
            state.fallbackPathKey=key;
            state.path=road.path;
            state.progress=0;
            state.map.stop(road.target,trip.leg==='pickup'?'Pickup':'Drop-off');
            if(firstRoute&&!state.cameraPoints?.length&&!(host.hasAttribute('data-local-captain')&&state.point))state.map.fit([state.point,road.target].filter(Boolean));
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
      const {point:sharedPoint,trip}=await response.json();
      if(!host.isConnected||state.disposed)return;
      if(!trip){
        delete host.dataset.routeEta;
        dispose(state);
        mounted.delete(host);
        canvas.hidden=true;
        host.querySelector('[data-live-recenter]').hidden=true;
        host.querySelector('[data-live-map-legend]').hidden=true;
        status.textContent='Live tracking is unavailable for this trip.';
        return;
      }
      const local=host.hasAttribute('data-local-captain');
      const point=(local&&recentCaptainPosition())||sharedPoint;
      if(!point)delete host.dataset.routeEta;
      if(state.map?.route&&(googleDenied||(state.route?.failed&&!state.path))){
        clearRoad(state);
        state.map.destroy();
        cancelAnimationFrame(state.animation);
        state.map=null;
        state.position=null;
        state.route=null;
        state.useRoadFallback=true;
        delete host.dataset.routeEta;
        host.querySelector('[data-live-map-legend]').hidden=true;
      }
      const center=point||trip.pickup||trip.drop;
      if(!state.map&&!state.roadRequest&&center){
        canvas.hidden=false;
        const zoom=local&&point?captainNavigationZoom:16;
        if(key&&!googleDenied&&!state.useRoadFallback)state.map=await googleMap(canvas,key,center,zoom).catch(()=>null);
        if(!state.map)state.map=await gpsMap(canvas,center,zoom);
        if(state.disposed||!host.isConnected){state.map?.destroy();return;}
        state.fitKey=null;
        canvas.hidden=!state.map;
        host.querySelector('[data-live-map-legend]').hidden=!state.map?.route;
      }
      canvas.hidden=!state.map;
      state.point=(local&&recentCaptainPosition())||point;
      if(state.map)moveCaptain(state,state.point);
      const target=trip[trip.leg];
      const fitKey=local&&state.point?'captain-follow':[trip.leg,target?.lat,target?.lng,Boolean(state.point)].join(':');
      state.cameraPoints=(state.point?[state.point,target]:[trip.pickup,target]).filter(Boolean);
      host.querySelector('[data-live-recenter]').hidden=!state.map;
      if(state.map&&state.fitKey!==fitKey&&state.cameraPoints.length){
        state.fitKey=fitKey;
        frameCamera(state,local);
      }else if(state.point&&changed(state.lastFollow,state.point))state.map?.follow(state.point);
      state.lastFollow=state.point;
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
      if(state.map)paintRoad(state,state.point);
      paintStatus(host,state,state.point);
    }catch{
      if(state.disposed||!host.isConnected)return;
      status.textContent='Live location temporarily unavailable.';
      delete host.dataset.routeEta;
      if(!host.hasAttribute('data-local-captain')||!recentCaptainPosition()){
        state.point=null;
        if(state.map)moveCaptain(state,null);
      }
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
    if(!state?.map)return;
    if(state.point)state.map.recenter(state.point,host.hasAttribute('data-local-captain')?captainNavigationZoom:16);
    else if(state.cameraPoints?.length)state.map.recenter(state.cameraPoints[0]);
  }
  function followLocal(event){
    if(document.hidden)return;
    const point=event.detail;
    for(const [host,state] of mounted){
      if(!host.hasAttribute('data-local-captain')||!state.map||!host.isConnected||host.getClientRects().length===0)continue;
      if(!changed(state.point,point))continue;
      state.point=point;
      state.lastFollow=point;
      moveCaptain(state,point);
      if(state.fitKey!=='captain-follow'){
        state.fitKey='captain-follow';
        frameCamera(state,true);
      }else state.map.follow(point);
      paintRoad(state,point);
      paintStatus(host,state,point);
    }
  }
  root.addEventListener('click',recenter);
  window.addEventListener('moveroute:captain-position',followLocal);
  const timer=setInterval(refresh,8000);
  function resume(){
    if(document.hidden)return;
    for(const state of mounted.values())state.lastUpdate=0;
    refresh();
  }
  window.addEventListener('online',resume);
  document.addEventListener('visibilitychange',resume);
  function stop(){clearInterval(timer);root.removeEventListener('click',recenter);window.removeEventListener('moveroute:captain-position',followLocal);window.removeEventListener('online',resume);document.removeEventListener('visibilitychange',resume);for(const state of mounted.values())dispose(state);mounted.clear();}
  window.addEventListener('pagehide',stop,{once:true});
  return {refresh,stop};
}
