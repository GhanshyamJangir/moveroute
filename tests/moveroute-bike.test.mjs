import test from 'node:test';
import assert from 'node:assert/strict';
import {issueRide,rideCode,matchesRide} from '../lib/bike-security.js';
import {pickupWaitPaise} from '../public/lib/ride-trip-fare.js';
import {cashReport} from '../lib/bike-finance.js';
process.env.MOVEROUTE_OTP_SECRET='fixture-only'.repeat(4);
test('Ride code tied to ride, time and status',()=>{
 const row={id:'demo',status:'arrived',pickup_arrived_at:new Date().toISOString(),code_attempts:0,pickup_code_encrypted:issueRide('demo')};
 const code=rideCode(row);
 assert.match(code,/^[1-9]\d{5}$/);
 assert.ok(matchesRide(row,code));
 for(const change of [{id:'another'},{status:'in_progress'},{code_attempts:5}])assert.equal(matchesRide({...row,...change},code),false);
 assert.equal(rideCode({...row,pickup_arrived_at:null}),null);
});
test('Bike waiting price is fixed at booking, free waiting may be zero',()=>{
 assert.equal(pickupWaitPaise('bike',new Date(0).toISOString(),180000,1,125),250);
 assert.equal(pickupWaitPaise('bike',new Date(0).toISOString(),180000,0,0),0);
});
test('Cash report rejects customer and captain settlement writes',async()=>{
 for(const role of ['customer','picker'])assert.equal((await cashReport({}, {role,status:'active'},{action:'receive'})).status,403);
});
test('Google bike estimate uses two-wheeler mode and km rounding with fixture response',async t=>{
 const {roadRoute}=await import('../lib/ride-road-quote.js');
 process.env.GOOGLE_ROUTES_API_KEY='test-only';
 t.mock.method(globalThis,'fetch',async (url,opts)=>{
  assert.equal(JSON.parse(opts.body).travelMode,JSON.parse(opts.body).origin.location.latLng.latitude===1?'TWO_WHEELER':'DRIVE');
  return Response.json({routes:[{duration:'601s',distanceMeters:7561,polyline:{geoJsonLinestring:{coordinates:[[2,1],[4,3]]}}}]});
 });
 const q=await roadRoute(1,2,{lat:3,lng:4});
 await roadRoute(2,3,{lat:4,lng:5},'auto');
 assert.equal(q.distanceKm,7.6);assert.equal(q.etaMinutes,11);assert.deepEqual(q.routeCoordinates,[[1,2],[3,4]]);
});
