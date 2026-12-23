import {remainingRoad} from '/lib/route-progress.js';
import {loadLeaflet} from '/lib/captain-idle-map.js';

import {recentCaptainPosition} from '/lib/captain-location.js';
import {googleMap,googleDenied,recenterButton} from '/lib/google-trip-map.js';

const captainNavigationZoom=19;

// All artwork faces north at zero bearing. Only whitelisted types enter the DOM.
function vehicleType(type){
  if(type==='tuktuk'||type==='auto')return 'auto';
  return ['bike','cab','mini_truck'].includes(type)?type:'unknown';
}
function vehicleIcon(type){
  const kind=vehicleType(type);
  const art={
    bike:`<rect x="21" y="1" width="6" height="62" rx="3" fill="#171e25"/>
      <path d="M18 19Q14 6 24 6T30 19L33 36 30 56Q24 62 18 56L15 36Z" fill="#252d37" stroke="#101822" stroke-width="2"/>
      <path d="M18 16Q24 12 30 16L31 30H17Z" fill="#ffb000"/>
      <rect x="20" y="7" width="8" height="4" rx="2" fill="#fff5ce"/>
      <path d="M5 15L24 19 43 15M11 15L8 9M37 15L40 9" stroke="#171e25" stroke-width="3" fill="none" stroke-linecap="round"/>
      <path d="M15 28L10 43M33 28L38 43" stroke="#222934" stroke-width="7" stroke-linecap="round"/>
      <path d="M17 27L9 29 6 17M31 27L39 29 42 17" fill="none" stroke="#ffa900" stroke-width="6" stroke-linejoin="round"/>
      <rect x="13" y="22" width="22" height="19" rx="7" fill="#ffc51b" stroke="#9a5702"/>
      <circle cx="24" cy="23" r="10" fill="#151c26"/><path d="M16 20Q24 13 32 20L31 23Q24 20 17 23Z" fill="#8495a3"/>
      <path d="M18 28Q24 34 30 28" stroke="#455565" stroke-width="2" fill="none"/>
      <rect x="18" y="43" width="12" height="10" rx="5" fill="#414854"/><rect x="20" y="54" width="8" height="4" rx="2" fill="#ff3930"/>`,
    auto:`<rect x="20" y="1" width="8" height="15" rx="4" fill="#17212b"/>
      <path d="M2 15L11 21M46 15L37 21" stroke="#1d2831" stroke-width="4" stroke-linecap="round"/>
      <path d="M6 22Q7 5 24 5T42 22V55Q41 61 24 61T6 55Z" fill="#ffbd08" stroke="#263440" stroke-width="2"/>
      <path d="M9 23Q10 13 24 13T39 23L36 28H12Z" fill="#213543"/>
      <path d="M13 20Q21 14 32 18L23 23H12Z" fill="#7395a3"/>
      <rect x="4" y="26" width="40" height="33" rx="7" fill="#008454" stroke="#162a28" stroke-width="2"/>
      <rect x="8" y="27" width="32" height="26" rx="5" fill="#20272b"/>
      <path d="M11 47V34Q11 30 15 30H34" stroke="#515b60" stroke-width="2" fill="none"/>
      <path d="M9 56H16M32 56H39" stroke="#ff4936" stroke-width="4"/><rect x="20" y="54" width="8" height="4" fill="#ffd930"/>`,
    cab:'<rect x="7" y="4" width="34" height="56" rx="11" fill="white" stroke="#28323b" stroke-width="3"/><path d="M10 16H38L34 26H14ZM14 45H34L38 51H10Z" fill="#28323b"/>',
    mini_truck:'<rect x="6" y="4" width="36" height="55" rx="6" fill="#334555"/><rect x="9" y="8" width="30" height="9" rx="3" fill="#a6d8fa"/><rect x="7" y="24" width="34" height="34" fill="#ddd"/>',
    unknown:'<circle cx="24" cy="32" r="12" fill="#15384e" stroke="white" stroke-width="4"/>'
  };
  return `<svg data-vehicle="${kind}" aria-hidden="true" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 64" width="40" height="44" style="display:block;transform-origin:center;filter:drop-shadow(0 1px 1px white) drop-shadow(1px 2px 2px #15223466)">${art[kind]}</svg>`;
}
function navigationFor(host){
  return {art:vehicleIcon(host.dataset.vehicle),rotateMap:host.hasAttribute('data-local-captain')};
}

async function gpsMap(canvas,center,zoom,navigation){
  const L=await loadLeaflet();
  // Rotate the street layer inside a clipped viewport. Attribution stays upright.
  const surface=canvas.ownerDocument?.createElement('div');
  let observer;
  if(surface){
    canvas.replaceChildren(surface);
    surface.style.cssText='position:absolute;left:50%;top:50%;transform:translate(-50%,-50%)';
    const resize=()=>{
      const size=Math.ceil(Math.hypot(canvas.clientWidth,canvas.clientHeight))+4;
      surface.style.width=surface.style.height=size+'px';
    };
    resize();
    observer=new ResizeObserver(()=>{resize();map.invalidateSize({pan:false});});
    observer.observe(canvas);
  }
  const map=L.map(surface||canvas,{scrollWheelZoom:false,zoomControl:false}).setView(center,zoom);
  let following=true;
  map.on('dragstart',()=>{following=false;});
  map.attributionControl.setPrefix(false);
  const credit=map.attributionControl.getContainer?.();
  if(credit){canvas.append(credit);credit.style.cssText='position:absolute;right:0;bottom:0;z-index:999;font:10px sans-serif;background:#fffe;padding:2px';}
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{
    attribution:'&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>',maxZoom:19
  }).addTo(map);
  let marker,stop;
  const line=L.polyline([],{color:'#2563eb',weight:5,opacity:.95}).addTo(map);
  const icon=L.divIcon({className:'mr-trip-vehicle',html:navigation.art,iconSize:[40,44],iconAnchor:[20,22]});
  let bearing=0;
  function turn(angle){
    bearing=angle;
    if(surface&&navigation.rotateMap)surface.style.transform='translate(-50%,-50%) rotate('+(-angle)+'deg)';
    const svg=marker?.getElement?.()?.firstElementChild;
    if(svg)svg.style.transform='rotate('+angle+'deg)';
  }
  return {
    zoom(level){if(following&&map.getZoom()!==level)map.setZoom?.(level,{animate:false});},
    heading:turn,
    move(kind,point){
      if(kind!=='captain')return;
      if(!point){marker?.remove();marker=null;}
      else if(marker){marker.setLatLng(point);if(following&&surface)map.panTo(point,{animate:false});}
      else {marker=L.marker(point,{icon,alt:'Captain location'}).addTo(map);turn(bearing);}
    },
    fit(points){if(points.length>1)map.fitBounds(points,{padding:[44,44],maxZoom:17});else if(points.length)map.setView(points[0],17);},
    recenter(point,minimumZoom=16){following=true;map.setView(point,Math.max(map.getZoom(),minimumZoom),{animate:false});},
    follow(point){if(following&&!surface)map.panTo(point);},
    draw(path){line.setLatLngs(path||[]);},
    stop(point,label){
      stop?.remove();
      stop=point?L.circleMarker(point,{radius:6,color:'#fff',weight:2,fillColor:'#2563eb',fillOpacity:1}).addTo(map):null;
    },
    destroy(){observer?.disconnect();map.remove();surface?.remove();credit?.remove();}
  };
}

export function liveCaptainMap(id,captain=false,type){
  return `<section class="live-captain-map" data-live-captain="${id}" data-vehicle="${vehicleType(type)}" ${captain?'data-local-captain':''} aria-label="${captain?'Ride navigation map':'Live Captain location'}"><div class="ride-map-frame"><div data-live-map-canvas hidden></div>${recenterButton.replace(' title="Recenter"','')}</div><div class="live-trip-legend" data-live-map-legend hidden><span><b>P</b> Pickup</span><span><b>D</b> Drop-off</span></div><p role="alert" data-route-warning hidden></p><p data-live-map-status role="status">${captain?'Loading your route…':'Connecting to Captain’s live location…'}</p></section>`;
}

const changed=(a,b)=>a?.lat!==b?.lat||a?.lng!==b?.lng;
function orient(state,point,road){
  if(!point||!state.map?.heading)return;
  const delta=(a,b)=>[(b.lng-a.lng)*Math.cos(a.lat*Math.PI/180)*111195,(b.lat-a.lat)*111195];
  const anchor=state.anchor||point;
  let [east,north]=delta(anchor,point);
  if(Math.hypot(east,north)>=5){
    state.anchor=point;
    state.moving=true;
  }else{
    state.anchor=anchor;
    if(state.moving||!road?.length)return;
    const next=road.find(p=>Math.hypot(...delta(road[0],p))>=6);
    if(!next)return;
    [east,north]=delta(road[0],next);
  }
  const target=Math.atan2(east,north)*180/Math.PI;
  if(state.angle==null){state.angle=target;state.map.heading(target);return;}
  const from=state.angle,turn=((target-from)%360+540)%360-180;
  if(Math.abs(turn)<3)return;
  cancelAnimationFrame(state.turn);
  const start=performance.now();
  function rotate(now){
    if(state.disposed||!state.map)return;
    const t=Math.min(1,Math.max(0,(now-start)/650));
    state.angle=from+turn*t*t*(3-2*t);
    state.map.heading(state.angle);
    if(t<1)state.turn=requestAnimationFrame(rotate);
  }
  state.turn=requestAnimationFrame(rotate);
}
const distance=(a,b)=>111195*Math.hypot(a.lat-b.lat,(a.lng-b.lng)*Math.cos(a.lat*Math.PI/180));
function guidedPoint(state,point){
  if(!point||!state.path?.length)return point;
  const foot=remainingRoad(state.path,point,state.progress).path[0];
  return foot&&distance(point,foot)<22?foot:point;
}
function monitor(host,state,point){
  if(!point){state.sample=null;return;}
  const time=point.measuredAt||Date.parse(point.updatedAt)||Date.now();
  const prev=state.sample;
  if(prev&&time<=prev.time)return;
  const speed=prev?distance(point,prev.point)/Math.max(1,(time-prev.time)/1000):0;
  state.sample={point,time};
  const road=state.path?.length?remainingRoad(state.path,point,state.progress).path:null;
  if(!road?.length)return;
  const gap=distance(point,road[0]);
  const warning=host.querySelector('[data-route-warning]');
  if(gap>65){
    state.strikes=(state.strikes||0)+1;
    if(state.strikes>=2){
      if(warning){warning.hidden=false;warning.textContent='Off the suggested route · Checking a new route';}
      if(Date.now()-(state.redirectAt||0)>14000){
        state.redirectAt=Date.now();
        if(state.route&&!state.route.pending)state.route.time=0;
        state.roadRequestedAt=0;
        state.lastUpdate=0;
      }
    }
  }else{
    state.strikes=0;
    if(warning)warning.hidden=true;
  }
  const ahead=road.find(p=>distance(p,road[0])>30);
  const angle=ahead?Math.atan2((ahead.lng-point.lng)*.892,ahead.lat-point.lat)*180/Math.PI:0;
  const turn=ahead&&state.angle!=null&&Math.abs(((angle-state.angle)%360+540)%360-180)>28;
  const level=turn||distance(point,road.at(-1))<90?19:speed>12?17:speed>5?18:19;
  if(level!==state.zoom&&Date.now()-(state.zoomAt||0)>4500){state.map.zoom?.(level);state.zoom=level;state.zoomAt=Date.now();}
}
function moveCaptain(state,point){

  if(!point){cancelAnimationFrame(state.turn);state.anchor=null;state.moving=false;state.angle=null;state.map.heading?.(0);}
  else orient(state,point);
  point=guidedPoint(state,point);
  cancelAnimationFrame(state.animation);
  if(!point||!state.position){
    state.position=point;
    state.map.move('captain',point);
    return;
  }
  if(!changed(state.position,point))return;
  const from=state.position,start=performance.now();
  const duration=state.local?750:2200;
  function animate(now){
    const fraction=Math.min(1,(now-start)/duration);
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
  orient(state,point,remaining.path);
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
  status.hidden=!!point;
  const location=host.hasAttribute('data-local-captain')?(point?'Your location':'Waiting for your location…'):point?'Captain location':'Connecting to Captain’s live location…';
  status.textContent=location+(!point&&state.path&&state.fallbackLeg?.startsWith('planned:')?' · Planned trip route':
    point&&(!state.path&&(state.route?.failed||state.roadUnavailable))?' · Road route unavailable':'');
}

function frameCamera(state,local){
  if(state.point)state.map.recenter(state.point,captainNavigationZoom);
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
            const captainPoint=state.point;
            const map=await gpsMap(canvas,captainPoint||road.path[0],captainPoint?captainNavigationZoom:16,navigationFor(host));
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
            if(firstRoute&&!state.cameraPoints?.length&&!(state.point))state.map.fit([state.point,road.target].filter(Boolean));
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

  function listen(host,state){
    if(state.local||!window.EventSource||!host.dataset.liveCaptain.startsWith('RD-')||state.stream||document.hidden)return;
    const stream=new window.EventSource('/api/trip-pulse?mode=stream&map=1&id='+encodeURIComponent(host.dataset.liveCaptain));
    state.stream=stream;
    stream.onmessage=event=>{
      if(state.disposed||!host.isConnected||document.hidden||!host.getClientRects().length){stream.close();state.stream=null;return;}
      const payload=JSON.parse(event.data);
      if(!payload.trip){stream.close();state.stream=null;}
      void update(host,state,payload);
    };
    stream.onerror=()=>{if(stream.readyState===2)state.stream=null;};
  }
  async function update(host,state,pushed){
    if(state.stream&&(document.hidden||!host.getClientRects().length)){state.stream.close();state.stream=null;}
    if(state.busy||(!pushed&&Date.now()-state.lastUpdate<5000)||!host.isConnected||host.getClientRects().length===0||document.hidden)return;
    state.busy=true;
    state.lastUpdate=Date.now();
    const canvas=host.querySelector('[data-live-map-canvas]');
    const status=host.querySelector('[data-live-map-status]');
    try{
      const query=new URLSearchParams({id:host.dataset.liveCaptain,map:'1'});
      const response=pushed?{ok:true,json:async()=>pushed}:await fetch('/api/live-trip-position?'+query,{cache:'no-store',signal:AbortSignal.timeout(6500)});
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
      listen(host,state);
      const local=host.hasAttribute('data-local-captain');
      const point=(local&&recentCaptainPosition())||sharedPoint;
      if(!point)delete host.dataset.routeEta;
      if(state.map?.route&&(googleDenied||state.map.raster||(state.route?.failed&&!state.path))){
        clearRoad(state);
        state.map.destroy();
        cancelAnimationFrame(state.animation);
        state.map=null;
        state.position=null;cancelAnimationFrame(state.turn);state.angle=null;state.anchor=null;state.moving=false;
        state.route=null;
        state.useRoadFallback=true;
        delete host.dataset.routeEta;
        host.querySelector('[data-live-map-legend]').hidden=true;
      }
      const center=point||trip.pickup||trip.drop;
      if(!state.map&&!state.roadRequest&&center){
        canvas.hidden=false;
        const zoom=point?captainNavigationZoom:16;
        if(key&&!googleDenied&&!state.useRoadFallback)state.map=await googleMap(canvas,key,center,zoom,navigationFor(host)).catch(()=>null);
        if(!state.map)state.map=await gpsMap(canvas,center,zoom,navigationFor(host));
        if(state.disposed||!host.isConnected){state.map?.destroy();return;}
        state.fitKey=null;
        canvas.hidden=!state.map;
        host.querySelector('[data-live-map-legend]').hidden=true;
      }
      canvas.hidden=!state.map;
      state.point=(local&&recentCaptainPosition())||point;
      if(state.map){
        if(state.leg!==trip.leg){state.leg=trip.leg;state.strikes=0;state.progress=0;state.path=null;state.sample=null;state.anchor=null;state.moving=false;}
        monitor(host,state,state.point);moveCaptain(state,state.point);
      }
      const target=trip[trip.leg];
      const fitKey=state.point?'captain-follow':[trip.leg,target?.lat,target?.lng,Boolean(state.point)].join(':');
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
      status.hidden=false;status.textContent='Live location temporarily unavailable.';
      delete host.dataset.routeEta;
      if(!host.hasAttribute('data-local-captain')||!recentCaptainPosition()){
        state.point=null;
        if(state.map)moveCaptain(state,null);
      }
    }finally{state.busy=false;}
  }
  function dispose(state){
    state.stream?.close();state.disposed=true;cancelAnimationFrame(state.turn);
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
      if(!mounted.has(host))mounted.set(host,{local:host.hasAttribute('data-local-captain')});
      void update(host,mounted.get(host));
    }
  }
  function recenter(event){
    const host=event.target.closest('[data-live-recenter]')?.closest('[data-live-captain]');
    const state=mounted.get(host);
    if(!state?.map)return;
    if(state.point)state.map.recenter(state.point,captainNavigationZoom);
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
      monitor(host,state,point);moveCaptain(state,point);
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
  const timer=setInterval(refresh,3000);
  function resume(){
    if(document.hidden){for(const state of mounted.values()){state.stream?.close();state.stream=null;}return;}
    for(const state of mounted.values())state.lastUpdate=0;
    refresh();
  }
  window.addEventListener('online',resume);
  document.addEventListener('visibilitychange',resume);
  function stop(){clearInterval(timer);root.removeEventListener('click',recenter);window.removeEventListener('moveroute:captain-position',followLocal);window.removeEventListener('online',resume);document.removeEventListener('visibilitychange',resume);for(const state of mounted.values())dispose(state);mounted.clear();}
  window.addEventListener('pagehide',event=>{if(!event.persisted)stop();});
  return {refresh,stop};
}
