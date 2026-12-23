// Native-only optional enhancements; never run native actions in ordinary browsers.
(()=>{
  if(!window.Capacitor?.isNativePlatform?.())return;
  const role=location.pathname.startsWith('/picker')?'picker':location.pathname.startsWith('/customer')?'customer':null;
  if(!role)return;
  const plugin=name=>window.Capacitor?.Plugins?.[name]||window.Capacitor?.registerPlugin?.(name);
  const push=plugin('PushNotifications');
  const app=plugin('App');
  const captainNative=role==='picker'&&window.Capacitor.isPluginAvailable?.('MoveRouteCaptain')?plugin('MoveRouteCaptain'):null;
  let token=null,binding=null,registering=false,screen=null,statusText='',permissionPending=false;
  let captainAlertSetup=null,captainAlertSetupPromise=null,alertSetupSupported=false;
  const captainPromptKey='moveRoute.captainNotificationPermissionRequested';
  let captainPrompted=false;
  function hasPrompted(){
    try{return captainPrompted||localStorage.getItem(captainPromptKey)==='1';}
    catch{return captainPrompted;}
  }
  function rememberPrompt(){
    captainPrompted=true;
    try{localStorage.setItem(captainPromptKey,'1');}catch{}
  }
  async function send(url,body){
    const response=await fetch(url,{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
    const result=await response.json().catch(()=>({}));
    if(!response.ok)throw new Error(result.error||'Could not save');
    return result;
  }
  function message(text){
    statusText=text;
    if(!screen)return;
    screen.textContent=text;
    if(role==='picker')screen.parentElement.hidden=!text&&!captainNative;
  }
  function wakeOffer(data){
    if(data?.service==='rides'&&((role==='picker'&&data.eventType==='offered')||(role==='customer'&&data.eventType==='drop_completion_requested'))){
      window.dispatchEvent(new Event('moveroute:ride-offer'));
    }
  }
  function bindPush(){
    binding??=Promise.all([
      push.addListener('registration',async event=>{
        token=event.value;
        try{await send('/api/native-device',{token,action:'register'});message(role==='picker'?'':'Ride notifications enabled.');}
        catch{message(role==='picker'?'Ride alerts could not connect. They will retry when you return to the app.':'Sign in and tap Enable ride alerts again.');}
      }),
      push.addListener('registrationError',()=>message('Could not register notifications.')),
      push.addListener('pushNotificationReceived',notification=>wakeOffer(notification.data)),
      push.addListener('pushNotificationActionPerformed',action=>wakeOffer(action.notification?.data))
    ]).catch(error=>{binding=null;throw error;});
    return binding;
  }
  async function register(prompt=false){
    if(!push?.requestPermissions||!push?.register)return;
    if(registering){
      permissionPending||=prompt;
      return;
    }
    registering=true;
    try{
      await bindPush();
      let permission=await push.checkPermissions?.();
      if(prompt&&permission?.receive!=='granted'&&
        (role==='customer'||(!hasPrompted()&&['prompt','prompt-with-rationale'].includes(permission?.receive)))){
        if(role==='picker')rememberPrompt();
        permission=await push.requestPermissions();
      }
      if(permission?.receive!=='granted'){
        if(prompt||permission?.receive==='denied'||(role==='picker'&&hasPrompted())){
          message('Allow notifications in Android settings to receive ride alerts.');
        }
        return;
      }
      message('');
      if(role==='picker'&&!window.Capacitor.isPluginAvailable?.('MoveRouteCaptain'))await push.createChannel?.({
        id:'moveroute-ride-offers',name:'Incoming rides',description:'Ride offers while you are online',
        importance:5,visibility:0,vibration:true
      });
      if(token&&role==='picker'){
        await send('/api/native-device',{token,action:'register'});
        return;
      }
      if(role==='customer')message('Registering notifications…');
      await push.register();
    }catch(error){
      message(role==='picker'?'Ride alerts could not connect. They will retry when you return to the app.':error.message||'Notification setup failed.');
    }finally{
      registering=false;
      if(permissionPending){
        permissionPending=false;
        void register(true);
      }
    }
  }
  // New Captain APKs advertise the setup interface through trackingStatus.
  // Older APKs retain the exact previous three-button workflow.
  async function requestRideNotifications(){
    if(push?.checkPermissions&&push?.requestPermissions){
      const status=await push.checkPermissions();
      if(['prompt','prompt-with-rationale'].includes(status?.receive)){
        rememberPrompt();
        const answer=await push.requestPermissions();
        if(answer?.receive==='granted')void register();
        return {opened:false};
      }
    }
    return captainNative.openRideAlertPermission({step:'notifications'});
  }
  function getCaptainAlertSetup(){
    if(!captainNative)return Promise.resolve(null);
    if(!captainAlertSetupPromise)captainAlertSetupPromise=Promise.resolve()
      .then(()=>captainNative.trackingStatus())
      .then(async initialState=>{
        if(initialState?.alertSetupVersion!==1)return null;
        alertSetupSupported=true;
        const {createCaptainAlertSetup}=await import('/lib/captain-alert-setup.js');
        captainAlertSetup=createCaptainAlertSetup({
          native:captainNative,initialState,requestNotifications:requestRideNotifications,
          readServer:()=>fetch('/api/native-device',{credentials:'same-origin',cache:'no-store'}).then(r=>r.ok?r.json():null),
          retryBackground:()=>window.dispatchEvent(new Event('moveroute:retry-background'))
        });
        return captainAlertSetup;
      }).catch(()=>{captainAlertSetupPromise=null;return null;});
    return captainAlertSetupPromise;
  }
  function panelReady(){
    mount();void register();
    if(role==='picker')void getCaptainAlertSetup().then(setup=>setup?.activate());
  }
  async function checkBackgroundAlerts(){
    if(!captainNative)return;
    window.dispatchEvent(new Event('moveroute:retry-background'));
    const [nativeState,server]=await Promise.all([
      Promise.resolve().then(()=>captainNative.trackingStatus()).catch(()=>null),
      fetch('/api/native-device',{credentials:'same-origin',cache:'no-store'}).then(r=>r.ok?r.json():null).catch(()=>null)
    ]);
    const age=t=>t?Math.max(0,Math.round((Date.now()-t)/1000))+'s ago':'not yet';
    const details=nativeState?
      'Background: '+(nativeState.running?'running':nativeState.state)+
      ' · GPS sync: '+age(nativeState.lastLocationSync)+
      ' · Background ride check: '+age(nativeState.lastOfferCheck)+
      ' · Notifications: '+(nativeState.alertsAllowed?'enabled':'blocked')
      :'Install the latest Captain APK to check native background service.';
    const push=server?' · Firebase: '+(server.firebaseConfigured?'configured':'not configured')+
      ' · Registered devices: '+server.registeredDevices:' · Firebase status unavailable';
    const diagnostics=document.getElementById('native-alert-diagnostics');
    if(diagnostics)diagnostics.textContent=details+push;
  }
  function mount(){
    const target=document.querySelector(role==='picker'?'#captain-profile':'#customer-profile .customer-profile-card');
    if(!target)return;
    if(target.querySelector('#native-app-tools')){screen=target.querySelector('#native-status');message(statusText);captainAlertSetup?.mount();return;}
    const box=document.createElement('div');box.id='native-app-tools';box.className='native-app-tools';
    box.innerHTML=(role==='customer'?'<div class="native-app-tools-row"><button class="button secondary" type="button" id="native-enable-alerts">Enable ride alerts</button></div>':captainNative?'<div class="native-app-tools-row"><button class="button secondary" type="button" id="native-alert-settings">Ride alert settings</button><button class="button secondary" type="button" id="native-popup-settings">Ride popup settings</button><button class="button secondary" type="button" id="native-alert-check">Check background alerts</button></div>':'')+
      '<p role="status" id="native-status" class="native-app-status"></p>'+(captainNative?'<p role="status" id="native-alert-diagnostics" class="native-app-status"></p>':'');
    target.append(box);screen=box.querySelector('#native-status');
    message(statusText);
    box.querySelector('#native-enable-alerts')?.addEventListener('click',()=>void register(true));
    box.querySelector('#native-alert-settings')?.addEventListener('click',()=>void captainNative.openAlertSettings().catch(()=>{}));
    box.querySelector('#native-popup-settings')?.addEventListener('click',()=>void Promise.resolve().then(()=>captainNative.openPopupSettings()).catch(()=>message('Install the latest Captain APK for ride popups.')));
    box.querySelector('#native-alert-check')?.addEventListener('click',()=>void checkBackgroundAlerts().catch(()=>{const d=document.getElementById('native-alert-diagnostics');if(d)d.textContent='Could not check background alerts.';}));
    captainAlertSetup?.mount();
  }
  // Bind before the native layer delivers a tap that started the app.
  if(push?.addListener)void bindPush().catch(()=>{});
  if(role==='picker')window.addEventListener('moveroute:captain-alert-preflight',event=>{
    if(!captainNative)return;
    event.detail.ready=getCaptainAlertSetup().then(async setup=>{
      if(setup){setup.activate();return setup.beforeOnline();}
      if(!alertSetupSupported)return true;
      try{return (await captainNative.trackingStatus()).alertsAllowed===true;}catch{return false;}
    });
  });
  if(role==='picker')window.addEventListener('moveroute:captain-online-tap',()=>{
    if(!captainNative){void register(true);return;}
    void getCaptainAlertSetup().then(setup=>{
      if(setup){void register();void setup.refresh({readPush:true});}
      else void register(true);
    });
  });
  window.addEventListener('moveroute:panel-ready',panelReady);
  if(document.querySelector('#captain-nav:not([hidden]),#customer-view-title'))panelReady();
  app?.addListener?.('backButton',({canGoBack})=>{
    if(!document.dispatchEvent(new Event('moveroute:native-back',{cancelable:true})))return;
    const dialog=[...document.querySelectorAll('dialog[open]')].at(-1);
    if(dialog){
      if(typeof dialog.requestClose==='function')dialog.requestClose();
      else if(dialog.dispatchEvent(new Event('cancel',{cancelable:true})))dialog.close();
      return;
    }
    if(canGoBack)window.history.back();
    else void app.minimizeApp?.();
  });
  // Refresh the profile status when opened.
  document.addEventListener('click',event=>{
    if(event.target.closest('[data-customer-tab="profile"],[data-captain-tab="profile"]'))queueMicrotask(()=>{mount();void captainAlertSetup?.refresh({readPush:true});});
  },true);
  if(app?.addListener)app.addListener('appStateChange',({isActive})=>{
    if(role==='picker')captainAlertSetup?.appState(isActive);
    if(!isActive)return;
    if(role==='picker'){
      void register();
      if(document.querySelector('#captain-nav:not([hidden])'))void getCaptainAlertSetup().then(setup=>setup?.activate());
      window.dispatchEvent(new Event('moveroute:ride-offer'));
    }else if(token)void send('/api/native-device',{token,action:'register'}).catch(()=>{});
  });
})();
