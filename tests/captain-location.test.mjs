import assert from 'node:assert/strict';
import test from 'node:test';
import {mountCaptainLocation,recentCaptainPosition} from '../public/lib/captain-location.js';

test('Captain sends a GPS point automatically and stops watching when offline', async t => {
  const browser = new EventTarget();
  const page = new EventTarget();
  const positions=[];
  browser.addEventListener('moveroute:captain-position',event=>positions.push(event.detail));
  let watchCallback, firstFix;
  const geolocation = {
    watchPosition: t.mock.fn(callback => { watchCallback=callback; return 1; }),
    getCurrentPosition: t.mock.fn(callback => { firstFix=callback; }),
    clearWatch: t.mock.fn()
  };
  Object.defineProperty(globalThis,'window',{value:browser,configurable:true});
  Object.defineProperty(globalThis,'document',{value:page,configurable:true});
  Object.defineProperty(globalThis.navigator,'geolocation',{value:geolocation,configurable:true});
  const fetchLocation=t.mock.method(globalThis,'fetch',async()=>new Response(null,{status:204}));
  t.after(()=>{
    browser.dispatchEvent(new Event('pagehide'));
    delete globalThis.navigator.geolocation;
    delete globalThis.document;
    delete globalThis.window;
  });

  const status={};
  const gps=mountCaptainLocation(status);
  assert.equal(geolocation.watchPosition.mock.callCount(),0);
  gps.setOnline(true);
  gps.setOnline(true);
  assert.equal(geolocation.watchPosition.mock.callCount(),1);
  const now=Date.now();
  const fix={coords:{latitude:26.88,longitude:75.78},timestamp:now-1000};
  firstFix(fix);
  watchCallback({coords:{latitude:26.89,longitude:75.79},timestamp:now});
  watchCallback(fix);
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(fetchLocation.mock.callCount(),1);
  const [url,options]=fetchLocation.mock.calls[0].arguments;
  assert.equal(url,'/api/parcel-presence');
  assert.deepEqual(JSON.parse(options.body),{action:'location',lat:26.88,lng:75.78,measuredAt:now-1000});
  assert.equal(status.hidden,true);
  assert.equal(positions.length,2);
  assert.equal(recentCaptainPosition().lat,26.89);

  gps.setOnline(false);
  assert.equal(recentCaptainPosition(),null);
  assert.deepEqual(geolocation.clearWatch.mock.calls[0].arguments,[1]);
  watchCallback(fix);
  assert.equal(fetchLocation.mock.callCount(),1);
});
