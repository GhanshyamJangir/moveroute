import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const css=read('public/ride-approved.css');
const rides=read('public/lib/rides.js');
const rule=(selector,key)=> {
  const found=[...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter(m=>m[1].trim()===selector);
  assert(found.length,'Rule missing: '+selector);
  return found.map(m=>m[2]).join(';').match(new RegExp('(?:^|;)\\s*'+key+'\\s*:\\s*([^;]+)'))?.[1].trim();
};
test('Mobile ride stages have independent map height and an unbounded, in-flow detail section',()=>{
  const mobile=css.slice(css.indexOf('/* Map and details share one document scroll'),css.indexOf('@media(prefers-reduced-motion:reduce)',css.indexOf('/* Map and details share one document scroll')));
  assert.match(mobile,/height:auto;min-height:0;overflow:visible/);
  assert.match(mobile,/\.ride-map-stage \.ride-stage-sheet\s*\{\s*position:relative;inset:auto;max-height:none;overflow:visible/);
  assert.doesNotMatch(css,/\.ride-map-stage:has\(\[data-live-map-canvas\].*?max-height:(?:42|50)%/s);
  assert.match(mobile,/height:clamp\(180px,34svh,310px\)/);
  assert.match(mobile,/animation:none/);
});
test('Initial booking card has no inner vertical clipping and Captain idle earnings do not overlap the map',()=>{
  assert.equal(rule('#ride-book-form .ride-address-step:not([hidden])','max-height'),'none');
  assert.equal(rule('#ride-book-form .ride-address-step:not([hidden])','overflow'),'visible');
  assert.equal(rule('#ride-book-form [data-city-map]','position'),'relative');
  assert.equal(rule('.captain-app #captain-earnings-strip:not([hidden])','margin'),'0 0 8px');
});
test('Mobile auth and bottom navigation have safe-area clearance and OTP keyboard exemption',()=>{
  assert.match(css,/--mr-nav-clearance:calc\(76px \+ env\(safe-area-inset-bottom,0px\)\)/);
  assert.match(css,/calc\(var\(--mr-nav-clearance\) \+ 12px\)/);
  assert.match(css,/\.captain-app\.mr-otp-editing \.captain-bottom-nav\{display:none!important\}/);
  assert.match(css,/align-content:safe center;justify-items:center/);
  assert.match(css,/\.panel-auth-page \.auth-card\{\s*width:100%;min-width:0/);
  assert.match(css,/width:min\(100%,560px\);max-width:100%;max-height:65dvh;object-fit:contain/);
});
test('Live re-render preserves same-ride scroll, resets on real transitions, and never moves Admin or hidden tabs',()=>{
  const start=rides.indexOf("    if(role!=='admin'&&!root.hidden){\n      // Only a real stage");
  assert(start>0);
  const source=rides.slice(start,rides.indexOf("    const form=view.querySelector('#ride-book-form');",start));
  const execute=Function('role','root','view','previousRideId','previousStage','previousScroll','previousCard','stage','window',source);
  const check=(role,hidden,oldId,oldStatus,newId,newStatus,expected)=>{
    const calls=[];
    const old=oldId?{dataset:{rideCardId:oldId,rideStatus:oldStatus}}:null;
    const card=newId?{dataset:{rideCardId:newId,rideStatus:newStatus}}:null;
    execute(role,{hidden},{querySelector:()=>card},oldId,oldStatus,190,old,card,{scrollTo:opts=>calls.push(opts)});
    assert.deepEqual(calls,expected===null?[]:[{top:expected,behavior:'instant'}]);
  };
  for(const role of ['customer','picker']){
    check(role,false,'ride1','accepted','ride1','accepted',190);
    check(role,false,'ride1','accepted','ride1','arrived',0);
    check(role,false,'ride1','accepted','ride2','accepted',0);
    check(role,false,'ride1','accepted',null,null,0);
    check(role,true,'ride1','accepted','ride1','accepted',null);
  }
  check('admin',false,'ride1','accepted','ride1','arrived',null);
});
test('Native APKs still load the existing production web URLs',()=>{
  const customer=JSON.parse(read('native/customer/capacitor.config.json'));
  const captain=JSON.parse(read('native/captain/capacitor.config.json'));
  assert.equal(customer.server.url,'https://moveroute.vercel.app/customer');
  assert.equal(captain.server.url,'https://moveroute.vercel.app/picker');
});
