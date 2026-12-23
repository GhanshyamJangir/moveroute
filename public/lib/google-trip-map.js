export const recenterButton='<button type="button" class="ride-map-recenter" data-live-recenter aria-label="Recenter map" title="Recenter" hidden><svg width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2" fill="currentColor"/><path d="M12 2v3m0 14v3M2 12h3m14 0h3"/></svg></button>';

const colors={pickup:'#006645',drop:'#b25314',captain:'#142b43'};
let googleMapsPromise;
export let googleDenied=false;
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

export async function googleMap(canvas,key,center,zoom=15,navigation=false){
  const maps=await loadGoogleMaps(key);
  const {Map,OverlayView,Polyline,Circle,Polygon}=await maps.importLibrary('maps');
  const map=new Map(canvas,{center,zoom,...(navigation?{
    renderingType:'VECTOR',tilt:0,headingInteractionEnabled:false,tiltInteractionEnabled:false,
    styles:[{elementType:'labels',stylers:[{visibility:'off'}]}]
  }:{}),disableDefaultUI:true,zoomControl:false,gestureHandling:'greedy',keyboardShortcuts:false});
  let demand=[],following=true;
  map.addListener('dragstart',()=>{following=false;});
  const line=new Polyline({map,strokeColor:'#2563eb',strokeOpacity:.95,strokeWeight:5});
  class Pin extends OverlayView{
    constructor(kind){
      super();
      this.element=document.createElement('span');
      this.element.className='live-captain-map-pin live-captain-map-pin--'+kind;
      this.element.style.backgroundColor=colors[kind];
      this.element.textContent={captain:'🏍',pickup:'P',drop:'D'}[kind];
      this.element.title={captain:'Captain location',pickup:'Pickup',drop:'Drop-off'}[kind];
      if(navigation){
        this.element.removeAttribute('title');
        if(kind==='captain'){
          this.element.style.cssText='position:absolute;display:block;width:40px;height:44px;transform:translate(-50%,-50%);background:transparent;border:0;box-shadow:none;z-index:5';
          this.element.innerHTML=navigation.art;
        }else this.element.textContent='';
      }
      this.element.setAttribute('role','img');
      this.element.setAttribute('aria-label',this.element.title||kind);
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
  function drawDemand(zones){
    for(const zone of demand)zone.setMap(null);
    demand=zones.map(({lat,lng,radiusM,color,opacity})=>new Circle({
      map,center:{lat,lng},radius:radiusM,
      strokeColor:color,strokeWeight:2,fillColor:color,fillOpacity:opacity,clickable:false
    }));
  }
  return {
    drawDemand,
    drawSearchCells(cells){
      for(const zone of demand)zone.setMap(null);
      demand=cells.map(paths=>new Polygon({map,paths,strokeColor:'#3679c8',strokeWeight:1.25,
        fillColor:'#438de4',fillOpacity:.20,clickable:false}));
    },
    zoom(level){if(following&&map.getZoom()!==level)map.setZoom(level);},
    heading(angle){
      if(navigation.rotateMap)map.setHeading((angle%360+360)%360);
      else if(navigation)pins.captain.element.firstElementChild.style.transform='rotate('+angle+'deg)';
    },
    get raster(){return navigation.rotateMap&&map.getRenderingType?.()==='RASTER';},
    move(kind,point){if(navigation&&following&&kind==='captain'&&point)map.setCenter(point);if(point)pins[kind].move(point);else pins[kind].setMap(null);},
    fit(points){
      const bounds=new maps.LatLngBounds();
      for(const point of points)bounds.extend(point);
      if(points.length===1||bounds.getNorthEast().equals(bounds.getSouthWest())){map.setCenter(points[0]);map.setZoom(16);}
      else map.fitBounds(bounds,44);
    },
    recenter(point,minimumZoom=16){following=true;map.setCenter(point);map.setZoom(Math.max(map.getZoom()||0,minimumZoom));},
    follow(point){if(following&&!navigation)map.panTo(point);},
    draw(path){line.setPath(path||[]);},
    async route(origin,destination,reportEstimate){
      const {Route}=await maps.importLibrary('routes');
      const fields=reportEstimate?['path','distanceMeters','durationMillis']:['path'];
      const {routes}=await Route.computeRoutes({origin,destination,travelMode:'DRIVING',fields});
      const route=routes?.[0];
      if(reportEstimate&&route?.path?.length&&Number.isFinite(route.distanceMeters)&&route.distanceMeters>=0&&Number.isFinite(route.durationMillis)&&route.durationMillis>=0){
        reportEstimate({distanceKm:Math.round(route.distanceMeters/100)/10,etaMinutes:Math.max(1,Math.ceil(route.durationMillis/60000))});
      }
      return route?.path?.map(point=>({lat:typeof point.lat==='function'?point.lat():point.lat,lng:typeof point.lng==='function'?point.lng():point.lng}));
    },
    destroy(){drawDemand([]);line.setMap(null);for(const pin of Object.values(pins))pin.setMap(null);maps.event.clearInstanceListeners(map);canvas.replaceChildren();}
  };
}

