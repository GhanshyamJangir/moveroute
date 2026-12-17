// Native-only optional enhancements; never run native actions in ordinary browsers.
(()=>{
  if(!window.Capacitor?.isNativePlatform?.())return;
  const role=location.pathname.startsWith('/picker')?'picker':location.pathname.startsWith('/customer')?'customer':null;
  if(!role)return;
  const plugin=name=>window.Capacitor?.Plugins?.[name]||window.Capacitor?.registerPlugin?.(name);
  const push=plugin('PushNotifications');
  const app=plugin('App');
  let token=null,bound=false,screen=null;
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
  function mount(){
    const target=document.querySelector(role==='picker'?'#captain-profile':'#customer-profile .customer-profile-card');
    if(!target)return;
    if(target.querySelector('#native-app-tools')){screen=target.querySelector('#native-status');return;}
    const box=document.createElement('div');box.id='native-app-tools';box.className='native-app-tools';
    box.innerHTML='<div class="native-app-tools-row"><button class="button secondary" type="button" id="native-enable-alerts">Enable ride alerts</button>'+
      '</div><p role="status" id="native-status" class="native-app-status"></p>';
    target.append(box);screen=box.querySelector('#native-status');
    box.querySelector('#native-enable-alerts').addEventListener('click',register);
  }
  // The panel renders after network login; check only when the user visits Profile.
  document.addEventListener('click',event=>{
    if(event.target.closest('[data-customer-tab="profile"],[data-captain-tab="profile"]'))queueMicrotask(mount);
  },true);
  if(app?.addListener)app.addListener('appStateChange',({isActive})=>{
    if(isActive&&token)void send('/api/native-device',{token,action:'register'}).catch(()=>{});
  });
})();
