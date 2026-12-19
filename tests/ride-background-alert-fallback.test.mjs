import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {handleRideRequest} from '../lib/ride-api.js';
import {rideNightQuote} from '../public/lib/ride-night-fare.js';

const request=new Request('https://moveroute.test/api/ride-focus',{headers:{cookie:'moveroute_session='+'a'.repeat(64)}});
const fixture=(ride,role='picker')=>({query:async(sql,args)=>{
  if(sql.startsWith('SELECT a.id'))return {rows:[{id:'captain',role,status:'active'}]};
  assert.deepEqual(args,['captain']);
  return {rows:ride?[ride]:[]};
}});

test('Native background checks return only the authenticated assigned offer and remaining server time',async()=>{
  const id='RD-1234567890ABCDEF';
  const now=Date.now();
  const data=await (await handleRideRequest(request,'ride-focus',fixture({id,status:'offered',offer_expires_at:new Date(now+30000).toISOString()}))).json();
  assert.equal(data.ride.id,id);
  assert.ok(data.offerRemainingMs>28000&&data.offerRemainingMs<=30000);
  for(const ride of [
    {id,status:'offered',offer_expires_at:new Date(now-1000).toISOString()},
    {id,status:'accepted',offer_expires_at:new Date(now+30000).toISOString()},
    {id,status:'offered',offer_expires_at:'invalid'},
    null
  ]){
    const value=await (await handleRideRequest(request,'ride-focus',fixture(ride))).json();
    assert.equal(value.offerRemainingMs,0);
  }
  assert.equal((await handleRideRequest(request,'ride-focus',fixture(null,'admin'))).status,401);
});

test('Background fallback is independent of FCM, posts only fresh assigned offers and respects Android settings',()=>{
  const base='native/captain/android/app/src/main/java/in/moveroute/captain/';
  const service=readFileSync(base+'CaptainTrackingService.java','utf8');
  const alert=readFileSync(base+'CaptainOfferAlert.java','utf8');
  const plugin=readFileSync(base+'MoveRouteCaptain.java','utf8');
  assert.match(service,/scheduleWithFixedDelay\(this::pollOffer,0,6,TimeUnit.SECONDS\)/);
  assert.match(service,/ORIGIN\+"\/api\/ride-focus\?nativeOffer=1"/);
  assert.match(service,/setRequestProperty\("Cookie",sessionCookie\)/);
  assert.match(service,/if\(activityVisible\(\)\)\{CaptainOfferPopup\.dismiss\(\);return;\}/);
  assert.match(service,/offerRemainingMs/);
  assert.match(service,/remaining<=0/);
  assert.match(service,/id.equals\(alertedRide\)/);
  assert.match(service,/CaptainOfferAlert.alreadyShowing/);
  assert.match(service,/CaptainOfferAlert.clear\(this\)/);
  assert.match(service,/sessionCookie.equals\(readSession\(\)\)/);
  assert.match(alert,/NotificationManagerCompat.from\(c\).areNotificationsEnabled\(\)/);
  assert.match(alert,/setTimeoutAfter\(Math.min\(remainingMs,180000L\)\)/);
  assert.match(alert,/VISIBILITY_PUBLIC/);
  assert.match(alert,/STREAM_ALARM/);
  assert.match(plugin,/waitForTracking/);
  assert.match(plugin,/lastOfferCheck/);
});
test('Day fare rule remains unchanged; a started extra kilometre explains Rs30 -> Rs40 if included distance is 3km',()=>{
  const settings={included_km:3,bike_base:30,bike_minimum:30,bike_per_km:10};
  assert.equal(rideNightQuote(settings,'bike',3,'2026-12-19T18:00:00+05:30').fare,30);
  assert.equal(rideNightQuote(settings,'bike',3.4,'2026-12-19T18:00:00+05:30').fare,40);
  assert.equal(rideNightQuote(settings,'bike',3.4,'2026-12-19T22:00:00+05:30').fare,54);
});
