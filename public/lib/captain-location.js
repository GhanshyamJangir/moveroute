let consentKey=null;
let consentGranted=false;
let lastPosition=null;

export function recentCaptainPosition(){
  return lastPosition&&Date.now()-lastPosition.measuredAt<15000?lastPosition:null;
}

export function configureCaptainLocationConsent(accountId){
  const key=accountId?'moveroute-location-sharing-v1:'+accountId:null;
  if(consentKey===key)return;
  consentKey=key;
  lastPosition=null;
  consentGranted=false;
  try{consentGranted=Boolean(key&&localStorage.getItem(key)==='accepted');}catch{}
}

export function hasCaptainLocationConsent(){
  return consentGranted;
}

export function confirmCaptainLocationSharing(){
  if(consentGranted)return true;
  if(!consentKey||!window.confirm('Go online and share your precise location? MoveRoute uses it to match nearby bookings and show your location on active trips. On Android, sharing can continue when the app is in the background. Switch Offline to stop sharing.'))return false;
  consentGranted=true;
  try{localStorage.setItem(consentKey,'accepted');}catch{}
  return true;
}

export function mountCaptainLocation(status){
  const capacitor=window.Capacitor;
  const geo=capacitor?.isNativePlatform?.()&&capacitor.isPluginAvailable?.('BackgroundGeolocation')
    ?capacitor.Plugins?.BackgroundGeolocation||capacitor.registerPlugin?.('BackgroundGeolocation'):null;
  const native=capacitor?.isNativePlatform?.()&&capacitor.isPluginAvailable?.('MoveRouteCaptain')
    ?capacitor.Plugins?.MoveRouteCaptain||capacitor.registerPlugin?.('MoveRouteCaptain'):null;
  let active=false,generation=0,watch=null,nativeWatch=null,requested=false,lastSent=0,lastSentCapture=0,sending=false,backgroundStarting=false;
  const options={enableHighAccuracy:true,timeout:12000,maximumAge:5000};
  const display=text=>{status.textContent=text;status.hidden=!text;};
  async function upload(lat,lng,accuracy,measuredAt,version){
    if(!active||version!==generation||!Number.isFinite(lat)||!Number.isFinite(lng))return;
    // A cached fix without a capture timestamp is not a new position.
    if(!Number.isFinite(measuredAt))return;
    const capturedAt=measuredAt;
    if((accuracy!=null&&(!Number.isFinite(accuracy)||accuracy<0||accuracy>65))||Date.now()-capturedAt>20000||capturedAt>Date.now()+5000)return;
    if(capturedAt>(lastPosition?.measuredAt||0)&&Date.now()-capturedAt<15000){
      lastPosition={lat,lng,measuredAt:capturedAt};
      if(!document.hidden)window.dispatchEvent(new CustomEvent('moveroute:captain-position',{detail:lastPosition}));
    }
    if(sending||capturedAt<=lastSentCapture||Date.now()-lastSent<5000)return;
    sending=true;
    lastSent=Date.now();
    try{
      const response=await fetch('/api/parcel-presence',{
        method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({action:'location',lat,lng,accuracy,measuredAt:capturedAt}),signal:AbortSignal.timeout(10000)
      });
      if(!response.ok)throw new Error('Location upload failed');
      if(version===generation){lastSentCapture=capturedAt;display('');}
    }catch{
      if(version===generation)display('Location will sync when the connection returns.');
    }finally{if(version===generation)sending=false;}
  }
  function requestPosition(){
    const gps=navigator.geolocation;
    if(!active||document.hidden||requested||!gps||Date.now()-lastSent<5000)return;
    const version=generation;
    requested=true;
    gps.getCurrentPosition(({coords,timestamp})=>{
      if(version!==generation)return;
      requested=false;
      void upload(coords.latitude,coords.longitude,coords.accuracy,timestamp,version);
    },error=>{
      if(version!==generation)return;
      requested=false;
      if(!lastSent)display(error.code===1?'Allow location in phone settings to share your live position.':'Getting your live location…');
    },options);
  }
  async function startNative(version){
    try{
      const id=await geo.addWatcher({
        backgroundMessage:'MoveRoute shares your location while you are online or on a trip.',
        backgroundTitle:'MoveRoute Captain location sharing',
        requestPermissions:true,stale:false,distanceFilter:0
      },(location,error)=>{
        if(error||!location)return;
        void upload(location.latitude,location.longitude,location.accuracy,location.time,version);
      });
      if(version!==generation){await geo.removeWatcher({id});return;}
      nativeWatch=id;
    }catch{
      if(version===generation&&!navigator.geolocation)display('Location access is unavailable on this device.');
    }
  }
  async function startBackground(version,retry=false){
    if(backgroundStarting||!active||version!==generation)return;
    backgroundStarting=true;
    try{
      if(native){
        try{
          if(retry&&typeof native.trackingStatus==='function'){
            const info=await native.trackingStatus().catch(()=>null);
            if(!info||info.running||!info.locationAllowed)return;
          }
          await native.startTracking();
          if(version!==generation&&!active){await native.stopTracking();return;}
          if(nativeWatch!==null){await geo.removeWatcher({id:nativeWatch}).catch(()=>{});nativeWatch=null;}
          return;
        }catch(error){
          if(version!==generation)return;
          display(error.message||'Background ride alerts unavailable. Open Profile to check.');
        }
      }
      if(geo&&nativeWatch===null)await startNative(version);
    }finally{backgroundStarting=false;}
  }
  function retryBackground(){
    if(native&&active&&!document.hidden&&typeof native.trackingStatus==='function')void startBackground(generation,true);
  }
  function start(version){
    void startBackground(version);
    if(!navigator.geolocation){
      if(!geo)display('Location access is unavailable on this device.');
      return;
    }
    watch=navigator.geolocation.watchPosition(({coords,timestamp})=>void upload(coords.latitude,coords.longitude,coords.accuracy,timestamp,version),error=>{
      if(version===generation&&!lastSent&&error.code===1)display('Allow location in phone settings to share your live position.');
    },options);
    requestPosition();
  }
  function setOnline(online){
    if(online===active)return;
    active=online;
    const version=++generation;
    requested=false;
    lastSent=0;
    lastSentCapture=0;
    sending=false;
    if(online){
      display('Getting your live location…');
      start(version);
      return;
    }
    lastPosition=null;
    if(native)void native.stopTracking().catch(()=>{});
    if(watch!==null){navigator.geolocation.clearWatch(watch);watch=null;}
    if(nativeWatch!==null){void geo.removeWatcher({id:nativeWatch}).catch(()=>{});nativeWatch=null;}
    display('');
  }
  const timer=setInterval(requestPosition,25000);
  document.addEventListener('visibilitychange',requestPosition);
  document.addEventListener('visibilitychange',retryBackground);
  window.addEventListener('moveroute:retry-background',retryBackground);
  window.addEventListener('online',requestPosition);
  window.addEventListener('pagehide',event=>{
    if(event.persisted)return;
    if(native){
      active=false;generation++;
      if(watch!==null){navigator.geolocation.clearWatch(watch);watch=null;}
      if(nativeWatch!==null){void geo.removeWatcher({id:nativeWatch}).catch(()=>{});nativeWatch=null;}
    }else setOnline(false);
    clearInterval(timer);
    document.removeEventListener('visibilitychange',requestPosition);
    document.removeEventListener('visibilitychange',retryBackground);
    window.removeEventListener('moveroute:retry-background',retryBackground);
    window.removeEventListener('online',requestPosition);
  });
  return {setOnline};
}
