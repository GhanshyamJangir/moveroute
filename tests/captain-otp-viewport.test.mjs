import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const src=read('public/lib/rides.js');
const css=read('public/ride-approved.css');
const from=src.indexOf('  // Keep the original pickup form');
const until=src.indexOf("  const waitTimer=role==='admin'",from);
assert(from>=0&&until>from);
const mount=Function('role','root','window','document','requestAnimationFrame','cancelAnimationFrame','setTimeout','clearTimeout','getPending','let actionPending=false;\n'+src.slice(from,until).replaceAll('actionPending','getPending()')+'\nreturn {otpEditing,onOtpFocus,onOtpBlur,onOtpPointerDown,onOtpPointerEnd,adjustOtpViewport,clearOtpViewport};');

function fixture({role='picker',viewport=true}={}){
  const events=new Map(),timers=new Map(),frames=new Map(),classes=new Set(),styles=new Map(),scrolls=[];
  const pane={scrollTop:0,getBoundingClientRect:()=>({top:8,bottom:330})};
  let rect={top:56,bottom:108},pending=false,serial=1;
  const app={classList:{add:v=>classes.add(v),remove:v=>classes.delete(v),contains:v=>classes.has(v)},style:{setProperty:(k,v)=>styles.set(k,v),removeProperty:k=>styles.delete(k)}};
  const document={activeElement:null,documentElement:{clientHeight:800},addEventListener:(k,v)=>events.set('d:'+k,v)};
  const root={hidden:false,closest:()=>app,addEventListener:(k,v)=>events.set('r:'+k,v)};
  const vv=viewport?{height:800,offsetTop:0,addEventListener:(k,v)=>events.set('v:'+k,v)}:null;
  const window={scrollY:240,innerHeight:800,visualViewport:vv,scrollTo:o=>scrolls.push(o),addEventListener:(k,v)=>events.set('w:'+k,v)};
  const input={isConnected:true,value:'123456',matches:s=>s==='.ride-pickup-stage .ride-otp-field',closest:s=>s==='.ride-pickup-sheet'?pane:null,getBoundingClientRect:()=>rect,blur(){document.activeElement=null;events.get('r:focusout')?.({target:input});}};
  const button={closest:s=>s==='.ride-pickup-sheet'?pane:s.includes('button')?button:null};
  const outside={closest:()=>null};
  const setFrame=fn=>{const id=serial++;frames.set(id,fn);return id;};
  const setTimer=fn=>{const id=serial++;timers.set(id,fn);return id;};
  function flushFrames(){const f=[...frames.values()];frames.clear();for(const fn of f)fn();}
  function flushTimers(){const f=[...timers.values()];timers.clear();for(const fn of f)fn();flushFrames();}
  const controller=mount(role,root,window,document,setFrame,id=>frames.delete(id),setTimer,id=>timers.delete(id),()=>pending);
  return {events,classes,styles,scrolls,input,button,outside,pane,document,window,vv,controller,flushFrames,flushTimers,
    focus(){document.activeElement=input;controller.onOtpFocus({target:input});flushFrames();},
    setRect(r){rect=r;},setPending(v){pending=v;}};
}
test('The focused Captain pickup sheet docks at the top even if Android never reports a resize',()=>{
  const f=fixture({viewport:false});
  f.focus();
  assert(f.classes.has('mr-otp-editing'));
  assert.equal(f.styles.get('--mr-otp-vv-top'),'0px');
  assert.equal(f.styles.get('--mr-otp-vv-height'),'800px');
  assert.equal(f.input.value,'123456');
  const dock=css.match(/\.captain-app\.mr-otp-editing \.ride-pickup-stage>\.ride-pickup-sheet\{([^}]+)\}/)?.[1]||'';
  assert.match(dock,/position:fixed!important/);
  assert.match(dock,/inset:calc\(var\(--mr-otp-vv-top,0px\) \+ 8px\)/);
  assert.match(dock,/max-height:calc\(var\(--mr-otp-vv-height,100dvh\) - 16px\)/);
  assert.match(dock,/overflow-y:auto!important/);
  assert.match(css,/\.ride-pickup-sheet>\.ride-stage-actions\{order:1\}/);
  assert.doesNotMatch(src.slice(from,until),/scrollIntoView|replaceChildren|appendChild/);
});
test('Visible viewport resize and pan reposition the actual form; keyboard dismissal restores the original scroll',()=>{
  const f=fixture();
  f.focus();
  f.vv.height=350;f.vv.offsetTop=90;
  f.events.get('v:resize')();f.flushFrames();
  assert.equal(f.styles.get('--mr-otp-vv-top'),'90px');
  assert.equal(f.styles.get('--mr-otp-vv-height'),'350px');
  f.vv.offsetTop=130;f.events.get('v:scroll')();f.flushFrames();
  assert.equal(f.styles.get('--mr-otp-vv-top'),'130px');
  f.vv.height=800;f.vv.offsetTop=0;f.events.get('v:resize')();f.flushFrames();
  // Full viewport must remain stable across the debounce.
  f.flushTimers();f.flushTimers();
  assert(!f.controller.otpEditing());
  assert.equal(f.input.value,'123456');
  assert.deepEqual(f.scrolls,[{top:240,behavior:'instant'}]);
});
test('Very short viewports scroll the dock itself without moving the document',()=>{
  const f=fixture();
  f.focus();
  f.vv.height=180;f.setRect({top:290,bottom:360});
  f.events.get('v:resize')();f.flushFrames();
  assert.equal(f.pane.scrollTop,38);
  assert.deepEqual(f.scrolls,[]);
});
test('Blur does not collapse the sheet during a held swipe or in-flight verification',()=>{
  const f=fixture();
  f.focus();
  f.controller.onOtpPointerDown({target:f.button,pointerId:7});
  f.document.activeElement=f.button;f.controller.onOtpBlur({target:f.input});
  f.flushTimers();
  assert(f.controller.otpEditing());
  f.setPending(true);f.controller.onOtpPointerEnd({pointerId:7});f.flushTimers();
  assert(f.controller.otpEditing());
  f.setPending(false);f.flushTimers();
  assert(!f.controller.otpEditing());
  assert.equal(f.input.value,'123456');
});
test('Outside tap exits the compact panel without deleting the entered code; Customer has no OTP dock',()=>{
  const f=fixture({viewport:false});
  f.focus();f.controller.onOtpPointerDown({target:f.outside,pointerId:1});
  assert(!f.controller.otpEditing());
  assert.equal(f.input.value,'123456');
  assert.equal(f.styles.size,0);
  const customer=fixture({role:'customer'});
  customer.focus();
  assert(!customer.controller.otpEditing());
  assert.equal(customer.events.size,0);
});
test('Polling cannot replace the Captain form during keyboard entry or a verification gesture',()=>{
  const guards=src.match(/if\(otpEditing\(\)\|\|\(\(role==='picker'\|\|role==='customer'\)/g)||[];
  assert.equal(guards.length,2);
  assert.match(src,/if\(otpEditing\(\)\)\{\s*event.stopImmediatePropagation\(\);event.preventDefault\(\);\s*if\(!actionPending\)\{otpInput.blur\(\);clearOtpViewport\(true\);\}/);
});
