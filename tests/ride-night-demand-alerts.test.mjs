process.env.MR_ROUTING_ORIGIN='https://routing.invalid';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {isNightRide,nightFare,rideNightQuote,nightPlatformPaise} from '../public/lib/ride-night-fare.js';
import {metersBetween,localDemandZones} from '../public/lib/captain-demand-zones.js';
import {captainTripEarningsPaise,totalRidePaise} from '../public/lib/ride-trip-fare.js';
import {bookingCommission,recordCollectedRide} from '../lib/ride-settlement.js';
import {handleRideRequest} from '../lib/ride-api.js';

const settings={included_km:3,commission_pct:20,bike_base:100,bike_per_km:10,bike_minimum:100,auto_base:100,auto_per_km:14,auto_minimum:100,cab_base:100,cab_per_km:20,cab_minimum:100};
test('Night boundaries use IST regardless of device timezone, including midnight',()=>{
  for(const [time,expected] of [
    ['2026-12-19T21:59:59+05:30',false],['2026-12-19T22:00:00+05:30',true],
    ['2026-12-20T00:00:00+05:30',true],['2026-12-20T05:59:59+05:30',true],
    ['2026-12-20T06:00:00+05:30',false],['2026-12-20T15:00:00+05:30',false]
  ])assert.equal(isNightRide(time),expected,time);
  for(const vehicle of ['bike','auto','cab']){
    assert.deepEqual(rideNightQuote(settings,vehicle,2,'2026-12-19T22:00:00+05:30'),{base:100,fare:135,surchargePaise:3500,platformPaise:1750,captainPaise:1750});
    assert.equal(rideNightQuote(settings,vehicle,2,'2026-12-20T06:00:00+05:30').fare,100);
  }
});
test('Night split is precise to paise, daily pass keeps the platform night share',async()=>{
  assert.deepEqual(nightFare(45,true),{fare:60.75,surchargePaise:1575,platformPaise:787,captainPaise:788});
  const ride={id:'RD-1234567890ABCDEF',captain_id:'captain',fare:'135.00',commission:'37.50',night_surcharge_paise:3500,wait_fee_paise:150};
  assert.equal(totalRidePaise(ride),13650);
  assert.equal(captainTripEarningsPaise(ride),9900);
  assert.equal(nightPlatformPaise(ride),1750);
  assert.equal(bookingCommission(ride,new Date(Date.now()+100000).toISOString()),20.5);
  assert.equal(bookingCommission(ride,null),37.5);
  const entries=[];
  await recordCollectedRide({query:async(sql,args)=>{
    if(sql.startsWith('SELECT drive_pass_until'))return {rows:[{}]};
    if(sql.includes('INSERT INTO captain_ledger'))entries.push(args);
    return {rows:[]};
  }},ride,'upi');
  assert.deepEqual(entries,[['captain',ride.id,'ride_commission',-3750]]);
});
test('Scheduled booking locks the 35% night fare and rejects a stale displayed quote',async t=>{
  t.mock.method(globalThis,'fetch',async()=>Response.json({routes:[{distance:2000,duration:430}]}));
  const env={};for(const k of ['RIDE_BOOKING_ENABLED','RIDE_TEST_PHONE_ALLOWLIST','PARCEL_CODE_SECRET','FIREBASE_SERVICE_ACCOUNT_JSON'])env[k]=process.env[k];
  Object.assign(process.env,{RIDE_BOOKING_ENABLED:'true',RIDE_TEST_PHONE_ALLOWLIST:'',PARCEL_CODE_SECRET:'night-test-secret-'.repeat(3)});
  delete process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  t.after(()=>{for(const [k,v] of Object.entries(env)){if(v===undefined)delete process.env[k];else process.env[k]=v;}});
  const date=new Date(Date.now()+86400000).toISOString().slice(0,10);
  const scheduledAt=date+'T22:00:00+05:30';
  let inserted;
  const client={query:async(sql,args)=>{if(sql.startsWith('INSERT INTO rides'))inserted=args;return {rows:[]};},release(){}};
  const db={connect:async()=>client,query:async sql=>{
    if(sql.startsWith('SELECT a.id'))return {rows:[{id:'customer',role:'customer',status:'active',phone:'9999999999'}]};
    if(sql.includes('INSERT INTO request_limits'))return {rows:[{hits:2}]};
    if(sql.includes('SELECT * FROM ride_settings'))return {rows:[settings]};
    throw Error('Unexpected query '+sql);
  }};
  const send=(quotedFare,vehicleType='bike')=>handleRideRequest(new Request('https://moveroute.test/api/ride-book',{
    method:'POST',headers:{origin:'https://moveroute.test','content-type':'application/json',cookie:'moveroute_session='+'a'.repeat(64)},
    body:JSON.stringify({vehicleType,pickup:'Pickup address',drop:'Destination address',pickupLat:26.91,pickupLng:75.81,destinationLat:26.94,destinationLng:75.84,distance:2,consent:true,scheduledAt,quotedFare})
  }),'ride-book',db);
  assert.equal((await send(100)).status,409);
  assert.equal(inserted,undefined);
  const response=await send(135);
  assert.equal(response.status,201);
  assert.equal((await response.json()).fare,135);
  assert.equal(inserted[10],135);assert.equal(inserted[11],27);assert.equal(inserted[16],3500);
 Object.assign(settings,{auto_base:120,auto_per_km:20,auto_minimum:120,auto_wait_paise:300,auto_free_minutes:3});
 assert.equal((await send(162,'auto')).status,201);
 assert.equal(inserted[2],'auto');assert.equal(inserted[10],162);assert.equal(inserted[17],300);
 assert.equal((await send(162,'cab')).status,422);
});
test('Demand circles are limited to full 3km extent, never show sparse cells or farther hotspots',()=>{
  const center={lat:26.91,lng:75.81};
  const zones=localDemandZones([
    {...center,rides:5},{lat:26.933,lng:75.81,rides:8},{lat:26.94,lng:75.81,rides:99},
    {lat:26.91,lng:75.81,rides:2},{lat:NaN,lng:75.81,rides:10}
  ],center);
  assert.equal(zones.length,2);
  for(const z of zones)assert.ok(metersBetween(z,center)+z.radiusM<=3000);
  assert.ok(zones[0].radiusM<850);
  assert.deepEqual(localDemandZones(zones,null),[]);
});
test('Native offer alert uses public high-priority channel with expiry and alarm audio; location is foreground-service scoped',()=>{
  const read=path=>readFileSync(path,'utf8');
  const manifest=read('native/captain/android/app/src/main/AndroidManifest.xml');
  assert.match(manifest,/foregroundServiceType="location"/);
  assert.match(manifest,/stopWithTask="false"/);
  const java='native/captain/android/app/src/main/java/in/moveroute/captain/';
  assert.match(read(java+'CaptainAlerts.java'),/USAGE_ALARM/);
  assert.match(read(java+'CaptainAlerts.java'),/VISIBILITY_PUBLIC/);
  assert.match(read(java+'CaptainTrackingService.java'),/measured<now-30000/);
  assert.match(read(java+'CaptainTrackingService.java'),/sessionCookie.equals\(readSession\(\)\)/);
  assert.match(read(java+'CaptainTrackingService.java'),/status==401\|\|status==403\|\|status==409/);
  assert.match(read('lib/native-push.js'),/priority:'high'/);
  assert.match(read('lib/native-push.js'),/ttl:remaining/);
  assert.match(read('lib/native-push.js'),/channelId:'moveroute-ride-offers-v2'/);
  assert.match(read('public/lib/captain-idle-map.js'),/L\.circle\(/);
  assert.match(read('public/lib/google-trip-map.js'),/new Circle\(/);
});
