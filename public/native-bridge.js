// Native-only optional enhancements; never run native actions in ordinary browsers.
(()=>{
  if(!window.Capacitor?.isNativePlatform?.())return;
  const role=location.pathname.startsWith('/picker')?'picker':location.pathname.startsWith('/customer')?'customer':null;
  if(!role)return;
  const plugin=name=>window.Capacitor?.Plugins?.[name]||window.Capacitor?.registerPlugin?.(name);
  const push=plugin('PushNotifications');
  const app=plugin('App');
  let token=null,binding=null,registering=false,screen=null;
  async function send(url,body){
    const response=await fetch(url,{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
    const result=await response.json().catch(()=>({}));
    if(!response.ok)throw new Error(result.error||'Could not save');
    return result;
  }
  function message(text){if(screen)screen.textContent=text;}
  function wakeOffer(data){
    if(role==='picker'&&data?.service==='rides'&&data.eventType==='offered'){
      window.dispatchEvent(new Event('moveroute:ride-offer'));
    }
  }
  function bindPush(){
    binding??=Promise.all([
      push.addListener('registration',async event=>{
        token=event.value;
        try{await send('/api/native-device',{token,action:'register'});message('Ride notifications enabled.');}
        catch{message('Sign in and tap Enable ride alerts again.');}
      }),
      push.addListener('registrationError',()=>message('Could not register notifications.')),
      push.addListener('pushNotificationReceived',notification=>wakeOffer(notification.data)),
      push.addListener('pushNotificationActionPerformed',action=>wakeOffer(action.notification?.data))
    ]).catch(error=>{binding=null;throw error;});
    return binding;
  }
  async function register(prompt=false){
    if(!push?.requestPermissions||!push?.register||registering)return;
    registering=true;
    try{
      await bindPush();
      let permission=await push.checkPermissions?.();
      if(prompt&&permission?.receive!=='granted')permission=await push.requestPermissions();
      if(permission?.receive!=='granted'){
        if(prompt)message('Allow notifications in Android settings to receive ride alerts.');
        return;
      }
      if(role==='picker')await push.createChannel?.({
        id:'moveroute-ride-offers',name:'Incoming rides',description:'Ride offers while you are online',
        importance:4,visibility:0,vibration:true
      });
      message('Registering notifications…');
      await push.register();
    }catch(error){message(error.message||'Notification setup failed.');}
    finally{registering=false;}
  }
  function mount(){
    const target=document.querySelector(role==='picker'?'#captain-profile':'#customer-profile .customer-profile-card');
    if(!target)return;
    if(target.querySelector('#native-app-tools')){screen=target.querySelector('#native-status');return;}
    const box=document.createElement('div');box.id='native-app-tools';box.className='native-app-tools';
    box.innerHTML='<div class="native-app-tools-row"><button class="button secondary" type="button" id="native-enable-alerts">Enable ride alerts</button>'+
      '</div><p role="status" id="native-status" class="native-app-status"></p>';
    target.append(box);screen=box.querySelector('#native-status');
    box.querySelector('#native-enable-alerts').addEventListener('click',()=>void register(true));
  }
  // Bind before the native layer delivers a tap that started the app.
  if(push?.addListener)void bindPush().catch(()=>{});
  window.addEventListener('moveroute:panel-ready',()=>{mount();void register();});
  if(document.querySelector('#captain-nav:not([hidden]),#customer-view-title')){mount();void register();}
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
    if(event.target.closest('[data-customer-tab="profile"],[data-captain-tab="profile"]'))queueMicrotask(mount);
  },true);
  if(app?.addListener)app.addListener('appStateChange',({isActive})=>{
    if(!isActive)return;
    if(token)void send('/api/native-device',{token,action:'register'}).catch(()=>{});
    if(role==='picker')window.dispatchEvent(new Event('moveroute:ride-offer'));
  });
})();
