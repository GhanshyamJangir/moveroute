// Native-only optional enhancements; never run native actions in ordinary browsers.
(()=>{
  if(!window.Capacitor?.isNativePlatform?.())return;
  const role=location.pathname.startsWith('/picker')?'picker':location.pathname.startsWith('/customer')?'customer':null;
  if(!role)return;
  const plugin=name=>window.Capacitor?.Plugins?.[name]||window.Capacitor?.registerPlugin?.(name);
  const push=plugin('PushNotifications');
  const geo=role==='picker'?plugin('BackgroundGeolocation'):null;
  const app=plugin('App');
  let watcher=null,token=null,bound=false,screen=null;
  async function send(url,body){
    const response=await fetch(url,{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
    const result=await response.json().catch(()=>({}));
    if(!response.ok)throw new Error(result.error||'Could not save');
    return result;
  }
  function message(text){if(screen)screen.textContent=text;}
  async function register(){
    if(!push?.requestPermissions||!push?.register){message('Native notifications unavailable in this build.');return;}
    try{
      // Only request after a deliberate tap, not on every login/page visit.
      let result=await push.checkPermissions?.();
      if(result?.receive!=='granted')result=await push.requestPermissions();
      if(result.receive!=='granted'){message('Notifications permission denied.');return;}
      if(!bound){
        await push.addListener('registration',async event=>{
          token=event.value;
          try{await send('/api/native-device',{token,action:'register'});message('Ride notifications enabled.');}
          catch{message('Sign in and tap Enable alerts again.');}
        });
        await push.addListener('registrationError',()=>message('Could not register notifications.'));
        await push.addListener('pushNotificationActionPerformed',()=>{
          if(location.pathname!== (role==='picker'?'/picker':'/customer'))location.assign(role==='picker'?'/picker':'/customer');
        });
        bound=true;
      }
      await push.register();
      message('Registering notifications…');
    }catch(error){message(error.message||'Notification setup failed.');}
  }
  async function stopTracking(){
    if(watcher===null)return;
    try{await geo?.removeWatcher?.({id:watcher});}catch{}
    watcher=null;
    message('Background GPS stopped.');
    updateButtons();
  }
  async function startTracking(){
    if(role!=='picker'||!geo?.addWatcher){message('Native GPS plugin unavailable.');return;}
    if(watcher!==null){await stopTracking();return;}
    try{
      const session=await fetch('/api/session',{credentials:'same-origin',cache:'no-store'}).then(r=>r.json());
      if(session.user?.role!=='picker'||session.user?.status!=='active')throw new Error('Sign in as approved Captain first.');
      // A visible persistent system notification is mandatory while tracking.
      watcher=await geo.addWatcher({backgroundMessage:'Your location is shared only while you are on duty.',
        backgroundTitle:'MoveRoute Captain location active',requestPermissions:true,stale:false,distanceFilter:30},async(location,error)=>{
        if(error){message('Location: '+(error.message||'permission unavailable'));return;}
        if(!location||!Number.isFinite(location.latitude)||!Number.isFinite(location.longitude))return;
        try{await send('/api/parcel-presence',{action:'location',lat:location.latitude,lng:location.longitude});}
        catch{ /* Do not stop tracking silently for temporary network failures. */ }
      });
      message('Background GPS on. Stop when off duty.');
      updateButtons();
    }catch(error){message(error.message||'Could not start GPS');}
  }
  function updateButtons(){
    const b=document.querySelector('#native-gps-toggle');
    if(b)b.textContent=watcher===null?'Start duty GPS':'Stop duty GPS';
  }
  function mount(){
    const target=document.querySelector(role==='picker'?'#captain-profile':'#customer-profile .customer-profile-card');
    if(!target)return;
    if(target.querySelector('#native-app-tools')){screen=target.querySelector('#native-status');return;}
    const box=document.createElement('div');box.id='native-app-tools';box.className='native-app-tools';
    box.innerHTML='<div class="native-app-tools-row"><button class="button secondary" type="button" id="native-enable-alerts">Enable ride alerts</button>'+
      (role==='picker'?'<button class="button secondary" type="button" id="native-gps-toggle">Start duty GPS</button>':'')+
      '</div><p role="status" id="native-status" class="native-app-status"></p>';
    target.append(box);screen=box.querySelector('#native-status');
    box.querySelector('#native-enable-alerts').addEventListener('click',register);
    box.querySelector('#native-gps-toggle')?.addEventListener('click',startTracking);
    updateButtons();
  }
  // The panel renders after network login; check only when the user visits Profile.
  document.addEventListener('click',event=>{
    if(event.target.closest('[data-customer-tab="profile"],[data-captain-tab="profile"]'))queueMicrotask(mount);
    if(role==='picker'&&event.target.closest('#staff-logout'))void stopTracking();
  },true);
  if(app?.addListener)app.addListener('appStateChange',({isActive})=>{
    if(isActive&&token)void send('/api/native-device',{token,action:'register'}).catch(()=>{});
  });
})();
