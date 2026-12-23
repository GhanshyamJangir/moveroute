import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {alertSteps,missingAlertSteps,nextAlertStep,revokedAlertSteps,createCaptainAlertSetup} from '../public/lib/captain-alert-setup.js';

const ready={alertSetupVersion:1,alertSetupSeen:false,alertsAllowed:true,buzzerReady:true,overlayAllowed:true,lockscreenAllowed:true,running:false,state:'Not running'};
const settle=()=>new Promise(resolve=>setImmediate(resolve));
function fixture(initial={...ready},options={}){
  let status={...initial},currentDialog=null,locked=false,otherModal=false,online=false,changed;
  const calls={status:0,seen:0,notifications:0,permissions:[],warnings:[],retry:0,server:0};
  function node(){
    return {
      dataset:{},children:new Map(),listeners:{},attributes:{},textContent:'',isConnected:true,open:false,
      querySelector(sel){return this.children.get(sel)||null;},
      addEventListener(key,fn){this.listeners[key]=fn;},
      click(){return this.listeners.click?.();},
      setAttribute(key,val){this.attributes[key]=val;},
      getAttribute(key){return this.attributes[key];},
      classList:{contains:()=>locked},
      replaceChildren(){this.children.clear();},
      showModal(){this.open=true;currentDialog=this;},
      close(){this.open=false;},
      append(child){child.isConnected=true;currentDialog=child;},
      set innerHTML(value){
        for(const step of alertSteps){
          const row=node();row.children.set('[data-alert-ready]',node());
          this.children.set('[data-alert-step="'+step.key+'"]',row);
        }
        for(const name of ['continue','later','help','popup-preferences'])this.children.set('[data-alert-'+name+']',node());
      }
    };
  }
  const panel=node(),nav=node(),toggle=node(),tools=node(),diagnostics=node(),row=node();
  tools.children.set('.native-app-tools-row',row);
  tools.children.set('#native-alert-diagnostics',diagnostics);
  toggle.getAttribute=()=>String(online);
  const doc={
    hidden:false,
    querySelector(sel){
      return {'.captain-app':panel,'#captain-nav':nav,'#captain-online-toggle':toggle,'#captain-profile #native-app-tools':tools,
        'dialog[open]':otherModal?{}:currentDialog?.open?currentDialog:null}[sel]||null;
    },
    createElement:()=>node()
  };
  const stored=new Map();
  if(options.previous)stored.set('moveroute.captain-alert-state-v1',JSON.stringify(options.previous));
  const win={
    localStorage:{getItem:key=>stored.get(key),setItem:(key,value)=>stored.set(key,value)},
    MutationObserver:class{constructor(fn){changed=fn;}observe(){}disconnect(){}},
    setTimeout(fn){queueMicrotask(fn);},setInterval(fn){this.timer=fn;return 1;},clearInterval(){},
    addEventListener(){}
  };
  const native={
    trackingStatus:async()=>{calls.status++;return {...status};},
    markRideAlertSetupSeen:async()=>{calls.seen++;status.alertSetupSeen=true;},
    openRideAlertPermission:async({step})=>{
      calls.permissions.push(step);
      if(!options.deny?.includes(step))status[alertSteps.find(x=>x.key===step).field]=true;
      return {opened:true};
    },
    showRideAlertWarning:async({step})=>calls.warnings.push(step),
    openPopupSettings:async()=>{}
  };
  const setup=createCaptainAlertSetup({native,initialState:initial,doc,win,
    requestNotifications:async()=>{calls.notifications++;if(!options.deny?.includes('notifications'))status.alertsAllowed=true;return {opened:false};},
    readServer:async()=>{calls.server++;if(options.serverError)throw Error('offline');return {firebaseConfigured:true,registeredDevices:1};},
    retryBackground:()=>calls.retry++
  });
  return {setup,calls,status:()=>status,change:patch=>Object.assign(status,patch),
    dialog:()=>currentDialog,tools,row,diagnostics,online(value){online=value;changed?.();},lock(value){locked=value;},otherModal(value){otherModal=value;},doc,win};
}
test('The setup reads actual Android permissions, rejects unknown states, and reports only newly revoked settings',()=>{
  assert.deepEqual(missingAlertSteps({...ready,overlayAllowed:false,lockscreenAllowed:false}).map(s=>s.key),['overlay','lockscreen']);
  assert.equal(nextAlertStep({...ready,alertsAllowed:false}),'notifications');
  assert.equal(nextAlertStep(ready),null);
  assert.equal(missingAlertSteps(null).length,4);
  assert.deepEqual(revokedAlertSteps(ready,{...ready,buzzerReady:false}).map(s=>s.key),['sound']);
  assert.deepEqual(revokedAlertSteps(null,{...ready,buzzerReady:false}),[]);
});
test('Fresh login requests OS permission automatically, waits for each return, has no custom buttons',async()=>{
  const f=fixture({...ready,alertsAllowed:false,overlayAllowed:false,lockscreenAllowed:false});
  f.setup.activate();await settle();
  assert.equal(f.dialog(),null);
  assert.equal(f.calls.notifications,1);
  assert.deepEqual(f.calls.permissions,['overlay']);
  assert.equal(f.row.hidden,true);
  assert.equal(f.calls.seen,0);
  f.setup.activate();await settle();
  assert.deepEqual(f.calls.permissions,['overlay']);
  f.setup.appState(false);f.setup.appState(true);await settle();
  assert.deepEqual(f.calls.permissions,['overlay','lockscreen']);
  f.setup.appState(false);f.setup.appState(true);await settle();
  assert.equal(f.calls.seen,1);
  f.setup.activate();await settle();
  assert.equal(f.calls.notifications,1);
  assert.equal(await f.setup.beforeOnline(),true);
  assert.equal(f.tools.querySelector('[data-captain-alert-status]'),null);
});
test('Denied notifications block Online; no recurring prompts without a deliberate Online attempt',async()=>{
  const f=fixture({...ready,alertsAllowed:false},{deny:['notifications'],serverError:true});
  f.setup.activate();await settle();
  assert.equal(f.calls.notifications,1);
  assert.equal(f.calls.seen,1);
  f.setup.activate();f.win.timer();await settle();
  assert.equal(f.calls.notifications,1);
  assert.equal(await f.setup.beforeOnline(),false);
  assert.equal(f.calls.notifications,2);
  assert.match(f.diagnostics.textContent,/Needs attention: Ride notifications/);
  f.change({alertsAllowed:true});
  assert.equal(await f.setup.beforeOnline(),true);
});
test('Optional OS settings may be denied and retain the fallback; they do not force a repeated prompt',async()=>{
  const f=fixture({...ready,overlayAllowed:false,lockscreenAllowed:false},{deny:['overlay','lockscreen']});
  f.setup.activate();await settle();
  assert.deepEqual(f.calls.permissions,['overlay']);
  f.setup.appState(false);f.setup.appState(true);await settle();
  assert.deepEqual(f.calls.permissions,['overlay','lockscreen']);
  f.setup.appState(false);f.setup.appState(true);await settle();
  assert.equal(f.calls.seen,1);
  assert.equal(await f.setup.beforeOnline(),true);
  assert.equal(f.status().overlayAllowed,false);
  assert.equal(f.status().lockscreenAllowed,false);
  f.setup.activate();await settle();
  assert.deepEqual(f.calls.permissions,['overlay','lockscreen']);
});
test('Already-granted permissions require no setup; online change and periodic checks retry stopped tracking only when online',async()=>{
  const f=fixture(ready);
  f.setup.activate();await settle();
  assert.equal(f.dialog(),null);
  assert.equal(f.calls.seen,1);
  assert.equal(f.calls.retry,0);
  f.online(true);await settle();
  assert.ok(f.calls.retry>=1);
  f.change({running:true,lastLocationSync:Date.now()});
  const retries=f.calls.retry;
  f.win.timer();await settle();
  assert.equal(f.calls.retry,retries);
  assert.match(f.diagnostics.textContent,/Background: running/);
  f.online(false);await settle();
  f.change({running:false});
  await f.setup.refresh();
  assert.equal(f.calls.retry,retries);
  assert.match(f.diagnostics.textContent,/Background: offline/);
});
test('A later revoked setting warns once; setup does not interrupt a current ride or another modal',async()=>{
  const f=fixture({...ready,alertSetupSeen:true},{previous:ready});
  f.setup.activate();await settle();
  f.change({overlayAllowed:false});
  await f.setup.refresh();await settle();
  await f.setup.refresh();await settle();
  assert.deepEqual(f.calls.warnings,['overlay']);
  assert.match(f.diagnostics.textContent,/Display over other apps/);
  assert.equal(f.dialog(),null);
  const g=fixture({...ready,lockscreenAllowed:false});
  g.lock(true);g.setup.activate();await settle();
  assert.deepEqual(g.calls.permissions,[]);
  g.lock(false);g.otherModal(true);await g.setup.refresh();
  assert.deepEqual(g.calls.permissions,[]);
  g.otherModal(false);await g.setup.refresh();await settle();
  assert.deepEqual(g.calls.permissions,['lockscreen']);
});
test('Native setup uses default app preferences with OS permission checks and keeps explicit opt-out',()=>{
  const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
  const base='native/captain/android/app/src/main/java/in/moveroute/captain/';
  const java=read(base+'MoveRouteCaptain.java'),popup=read(base+'CaptainOfferPopup.java');
  assert.match(popup,/getBoolean\("overlay",true\)&&Settings.canDrawOverlays/);
  assert.match(popup,/getBoolean\("lockscreen",true\)/);
  assert.match(popup,/manager.canUseFullScreenIntent\(\)/);
  assert.match(java,/putBoolean\("overlay",false\).putBoolean\("lockscreen",false\)/);
  assert.match(java,/result.put\("alertSetupVersion",1\)/);
  assert.match(java,/ACTION_MANAGE_OVERLAY_PERMISSION/);
  assert.match(java,/ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT/);
  assert.match(java,/channel.getSound\(\)!=null&&channel.shouldVibrate\(\)/);
  assert.doesNotMatch(java,/setStreamVolume|setInterruptionFilter|setRingerMode|grantRuntimePermission/);
  const bridge=read('public/native-bridge.js');
  assert.match(bridge,/if\(initialState\?\.alertSetupVersion!==1\)return null/);
  assert.match(bridge,/if\(role==='picker'\)void getCaptainAlertSetup/);
  assert.match(bridge,/else void register\(true\)/);
  assert.match(bridge,/role==='customer'\?'<div class="native-app-tools-row"><button[^>]*>Enable ride alerts/);
  assert.match(bridge,/requestPermissions\(\)/);
  assert.match(bridge,/captainAlertSetup\?\.appState\(isActive\)/);
  assert.match(read('public/panels/operations.js'),/if\(!await detail.ready\)return/);
  assert.doesNotMatch(read('public/lib/captain-alert-setup.js'),/createElement\(|showModal\(|innerHTML/);
});
