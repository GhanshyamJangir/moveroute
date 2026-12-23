// Captain-only first-run setup; Android owns the permission dialogs.
export const alertSteps=Object.freeze([
  {key:'notifications',field:'alertsAllowed',label:'Ride notifications'},
  {key:'sound',field:'buzzerReady',label:'Buzzer & vibration'},
  {key:'overlay',field:'overlayAllowed',label:'Display over other apps'},
  {key:'lockscreen',field:'lockscreenAllowed',label:'Lock screen alerts'}
]);
export const missingAlertSteps=state=>alertSteps.filter(step=>state?.[step.field]!==true);
export const revokedAlertSteps=(before,after)=>alertSteps.filter(step=>before?.[step.field]===true&&after?.[step.field]===false);
export const nextAlertStep=(state,attempted=new Set())=>missingAlertSteps(state).find(step=>!attempted.has(step.key))?.key||null;

export function createCaptainAlertSetup({
  native,requestNotifications,readServer,retryBackground,
  doc=document,win=window,initialState
}){
  let state=initialState,server=null,active=false,foreground=true;
  let pendingRefresh=null,serverPending=false,serverChecked=0,observer=null,observedToggle=null;
  let busy=false,waitingForReturn=false,markPending=false,serverMessage='',warningPending=false,scheduled=false;
  const attempted=new Set();
  const storageKey='moveroute.captain-alert-state-v1';
  let previous=null;
  try{previous=JSON.parse(win.localStorage.getItem(storageKey)||'null');}catch{}

  const panel=()=>doc.querySelector('.captain-app');
  const nav=()=>doc.querySelector('#captain-nav');
  const visible=()=>active&&foreground&&!doc.hidden&&Boolean(nav()&&!nav().hidden&&panel());
  const online=()=>doc.querySelector('#captain-online-toggle')?.getAttribute('aria-checked')==='true';
  function canRequest(){
    return visible()&&!online()&&!panel()?.classList.contains('mr-ride-nav-locked')&&!doc.querySelector('dialog[open]');
  }
  function rememberSeen(){
    if(state?.alertSetupSeen||markPending)return;
    markPending=true;
    Promise.resolve().then(()=>native.markRideAlertSetupSeen()).then(()=>{
      if(state)state={...state,alertSetupSeen:true};
    }).catch(()=>{}).finally(()=>{markPending=false;});
  }
  function savePermissions(s){
    if(!s)return;
    const snapshot=Object.fromEntries(alertSteps.map(step=>[step.field,s[step.field]===true]));
    const revoked=revokedAlertSteps(previous,snapshot);
    previous=snapshot;
    try{win.localStorage.setItem(storageKey,JSON.stringify(snapshot));}catch{}
    if(revoked.length&&visible()&&!busy&&!warningPending){
      warningPending=true;
      Promise.resolve().then(()=>native.showRideAlertWarning({step:revoked[0].key}))
        .catch(()=>{}).finally(()=>{warningPending=false;});
    }
  }
  function profileText(){
    const missing=missingAlertSteps(state);
    const permissionText=missing.length?'Needs attention: '+missing.map(x=>x.label).join(', '):'Permissions ready';
    const background=state?.running?'Background: running':online()?'Background: '+(state?.state||'not running'):'Background: offline';
    const age=t=>t?Math.max(0,Math.round((Date.now()-t)/1000))+'s ago':'not yet';
    const gps=state?.running?' · GPS sync: '+age(state.lastLocationSync):'';
    const checks=state?.running?' · Background ride check: '+age(state.lastOfferCheck):'';
    const push=server?' · Push: '+(server.firebaseConfigured?'configured':'not configured')+' · Registered devices: '+server.registeredDevices:'';
    return permissionText+' · '+background+gps+checks+push+serverMessage;
  }
  function mount(){
    const tools=doc.querySelector('#captain-profile #native-app-tools');
    if(!tools)return;
    // No custom permission buttons or setup popup for new Captain APKs.
    const row=tools.querySelector('.native-app-tools-row');
    if(row){row.replaceChildren();row.hidden=true;}
    const diagnostics=tools.querySelector('#native-alert-diagnostics');
    if(diagnostics)diagnostics.textContent=profileText();
  }
  function schedule(){
    if(scheduled||busy||waitingForReturn||state?.alertSetupSeen||!canRequest())return;
    scheduled=true;
    // Let the signed-in panel finish rendering before showing Android settings.
    win.setTimeout(()=>{
      scheduled=false;
      if(busy||waitingForReturn||state?.alertSetupSeen||!canRequest())return;
      const step=nextAlertStep(state,attempted);
      if(step)void request(step);
      else rememberSeen();
    },400);
  }
  async function request(step){
    if(busy||waitingForReturn||!canRequest())return false;
    busy=true;
    attempted.add(step);
    waitingForReturn=true;
    try{
      // Native settings return opened=true; the next request waits for app resume.
      // A runtime dialog resolves only after the Captain has made a choice.
      const result=step==='notifications'?await requestNotifications():await native.openRideAlertPermission({step});
      if(result?.opened!==true)waitingForReturn=false;
    }catch{
      waitingForReturn=false;
    }finally{
      busy=false;
      if(visible())await refresh();
      schedule();
    }
    return state?.alertsAllowed===true;
  }
  function refreshServer(force){
    if(serverPending||(!force&&Date.now()-serverChecked<60000))return;
    serverPending=true;serverChecked=Date.now();
    Promise.resolve().then(readServer).then(result=>{
      server=result||null;serverMessage=result?'':' · Push status unavailable';
    }).catch(()=>{server=null;serverMessage=' · Push status unavailable';})
      .finally(()=>{serverPending=false;if(visible())mount();});
  }
  function refresh({readPush=false}={}){
    if(!visible())return Promise.resolve();
    if(readPush||online())refreshServer(readPush);
    if(pendingRefresh)return pendingRefresh;
    pendingRefresh=(async()=>{
      let latest;
      try{latest=await native.trackingStatus();}catch{return;}
      if(!visible()||latest?.alertSetupVersion!==1)return null;
      state=latest;
      savePermissions(state);
      mount();
      if(online()&&!state.running)retryBackground();
      schedule();
      return latest;
    })().finally(()=>{pendingRefresh=null;});
    return pendingRefresh;
  }
  function watchOnline(){
    const toggle=doc.querySelector('#captain-online-toggle');
    if(toggle===observedToggle)return;
    observer?.disconnect();observedToggle=toggle;
    if(toggle&&typeof win.MutationObserver==='function'){
      observer=new win.MutationObserver(()=>void refresh({readPush:true}));
      observer.observe(toggle,{attributes:true,attributeFilter:['aria-checked']});
    }
  }
  function activate(){
    active=true;
    watchOnline();
    mount();
    void refresh({readPush:true});
  }
  function appState(isActive){
    foreground=isActive;
    if(!isActive)return;
    waitingForReturn=false;
    activate();
  }
  async function beforeOnline(){
    const latest=await refresh({readPush:true});
    if(latest?.alertsAllowed===true)return true;
    // Denied notification permission stays denied. A deliberate Online attempt
    // may retry Android's permission screen; the Captain remains Offline.
    if(latest&&!busy&&!waitingForReturn)await request('notifications');
    return false;
  }
  const interval=win.setInterval(()=>{
    if(!visible())return;
    watchOnline();
    if(online()||!state?.alertSetupSeen)void refresh();
  },30000);
  win.addEventListener('pagehide',event=>{
    if(event.persisted)return;
    active=false;win.clearInterval(interval);observer?.disconnect();
  },{once:true});
  return {activate,appState,mount,refresh,beforeOnline};
}
