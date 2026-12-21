process.env.MR_ROUTING_ORIGIN='https://routing.invalid';
import assert from 'node:assert/strict';
import test from 'node:test';
import pg from 'pg';
import {GET} from '../app/api/ride-road-estimate/route.js';

test('Ride ETA is private, follows the ride stage and requires recent Captain GPS', async t => {
  const original = process.env.DATABASE_URL;
  process.env.DATABASE_URL = 'postgres://localhost/moveroute_test';
  t.after(() => {
    if (original === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = original;
  });
  const now = Date.now();
  const request = () => new Request('https://moveroute.test/api/ride-road-estimate?etaRideId=RD-ETA', {
    headers: {Cookie: 'moveroute_session=' + 'a'.repeat(64)}
  });
  let viewer = {id: 'passenger', role: 'customer'};
  const ride = {
    status: 'accepted', captain_id: 'captain',
    captain_lat: 26.91, captain_lng: 75.75, captain_location_at: new Date(now),
    pickup_lat: 26.94, pickup_lng: 75.76, drop_lat: 26.91, drop_lng: 75.81
  };
  t.mock.method(pg.Pool.prototype, 'query', async (sql, values) => {
    if (sql.startsWith('SELECT a.id')) return {rows: [viewer]};
    if (sql.includes('FROM rides r LEFT JOIN accounts a')){
      assert.deepEqual(values, ['RD-ETA', viewer.id]);
      return {rows: viewer.id === 'passenger' ? [ride] : []};
    }
    if (sql.startsWith('INSERT INTO request_limits')) return {rows: [{hits: 2}]};
    throw Error('Unexpected database access');
  });
  const provider = t.mock.method(globalThis, 'fetch', async url => {
    if (url.includes('75.76,26.94')) return Response.json({routes: [{distance: 2600, duration: 310}]});
    assert.match(url, /75\.75,26\.91;75\.81,26\.91/);
    return Response.json({routes: [{distance: 4100, duration: 427}]});
  });

  const pickup = await GET(request());
  assert.equal(pickup.headers.get('cache-control'), 'private, no-store');
  const approach=await pickup.json();
  assert.equal(approach.etaMinutes, 6);
  assert.equal(approach.distanceKm, 2.6);
  assert.equal((await (await GET(request())).json()).etaMinutes, 6);
  assert.equal(provider.mock.callCount(), 1);

  ride.status = 'arrived';
  assert.deepEqual(await (await GET(request())).json(), {stage: 'arrived', etaMinutes: null});
  ride.status = 'in_progress';
  const drop = await (await GET(request())).json();
  assert.equal(drop.stage, 'in_progress');
  assert.equal(drop.etaMinutes, 8);
  assert.equal(drop.distanceKm, 4.1);
  assert.deepEqual(Object.keys(drop), ['stage', 'etaMinutes', 'distanceKm', 'estimatedAt']);

  ride.captain_location_at = new Date(now - 125000);
  assert.deepEqual(await (await GET(request())).json(), {
    stage: 'in_progress', etaMinutes: null, reason: 'location_pending'
  });
  viewer = {id: 'other', role: 'customer'};
  assert.equal((await GET(request())).status, 404);
  viewer = {id: 'captain', role: 'picker'};
  assert.equal((await GET(request())).status, 401);
  assert.equal(provider.mock.callCount(), 2);
});

test('Captain pickup leg uses current GPS and only serves the Captain assigned to an open offer',async t=>{
  const originAt=new Date();
  const ride={pickup_lat:26.92,pickup_lng:75.78,captain_lat:26.85,captain_lng:75.76,captain_location_at:originAt};
  let user={id:'captain',role:'picker'};
  let expired=false;
  t.mock.method(pg.Pool.prototype,'query',async(sql,values)=>{
    if(sql.startsWith('SELECT a.id'))return {rows:[user]};
    if(sql.includes('FROM rides r JOIN accounts a')){
      assert.match(sql,/r\.offer_expires_at>now\(\)/);
      assert.deepEqual(values,['RD-PICKUP',user.id]);
      return {rows:user.id==='captain'&&!expired?[ride]:[]};
    }
    if(sql.startsWith('INSERT INTO request_limits'))return {rows:[{hits:2}]};
    throw Error('Unexpected database access');
  });
  const provider=t.mock.method(globalThis,'fetch',async url=>{
    assert.match(url,/75\.76,26\.85;75\.78,26\.92/);
    return Response.json({routes:[{distance:4250,duration:530}]});
  });
  const request=()=>new Request('https://moveroute.test/api/ride-road-estimate?rideId=RD-PICKUP&leg=pickup',{
    headers:{Cookie:'moveroute_session='+'a'.repeat(64)}
  });
  const response=await GET(request());
  assert.equal(response.headers.get('cache-control'),'private, no-store');
  assert.deepEqual(await response.json(),{distanceKm:4.3,etaMinutes:9});
  assert.deepEqual(await (await GET(request())).json(),{distanceKm:4.3,etaMinutes:9});
  ride.captain_location_at=new Date(originAt.getTime()-125000);
  assert.deepEqual(await (await GET(request())).json(),{distanceKm:null,reason:'location_pending'});
  expired=true;
  assert.equal((await GET(request())).status,404);
  expired=false;
  user={id:'other',role:'picker'};
  assert.equal((await GET(request())).status,404);
  user={id:'customer',role:'customer'};
  assert.equal((await GET(request())).status,401);
  assert.equal(provider.mock.callCount(),1);
});
