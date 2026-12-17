import test from 'node:test';
import assert from 'node:assert/strict';
import {liveTripPosition,adminManage} from '../lib/captain-operations.js';
import {nearestParcelCaptain} from '../lib/parcel-dispatch.js';
import {rideCancellationFee} from '../lib/ride-policy.js';

test('Scheduled rides have zero cancellation fee before dispatch',()=>{
  assert.equal(rideCancellationFee({}, {status:'scheduled',fare:129}),0);
});

test('Parcel matching chooses the closest free Captain with the requested vehicle and within the radius',()=>{
  const parcel={pickup_lat:26.91,pickup_lng:75.81,vehicle_type:'bike'};
  const candidates=[
    {id:'car',vehicle_type:'cab',captain_lat:26.91,captain_lng:75.81},
    {id:'busy',vehicle_type:'bike',captain_lat:26.91,captain_lng:75.81,busy:true},
    {id:'far',vehicle_type:'bike',captain_lat:26.98,captain_lng:75.81},
    {id:'near',vehicle_type:'bike',captain_lat:26.92,captain_lng:75.81}
  ];
  assert.equal(nearestParcelCaptain(parcel,candidates,10)?.id,'near');
  assert.equal(nearestParcelCaptain(parcel,candidates,0.2),undefined);
});

test('Live tracking is limited to the signed-in customer’s active trip and a fresh position',async()=>{
  const point={lat:26.91,lng:75.81,updatedAt:'2026-12-17T04:00:00Z'};
  const db={query:async(sql,[id,owner,states])=>{
    assert.match(sql,/t\.customer_id=\$2/);
    assert.match(sql,/interval '90 seconds'/);
    assert.deepEqual(states,['accepted','arrived','in_progress']);
    assert.equal(id,'RD-1234567890ABCD12');
    return {rows:owner==='customer'?[point]:[]};
  }};
  const req=new Request('https://moveroute.test/api/live-trip-position?id=RD-1234567890ABCD12');
  const owner={role:'customer',status:'active',id:'customer'};
  assert.deepEqual(await (await liveTripPosition(db,owner,req)).json(),{point});
  assert.deepEqual(await (await liveTripPosition(db,{...owner,id:'other'},req)).json(),{point:null});
  assert.equal((await liveTripPosition(db,{role:'picker',status:'active'},req)).status,403);
});

test('Admin cleanup requires confirmation and rejects active trips',async()=>{
  const calls=[];
  const db={connect:async()=>({query:async(sql)=>{
    calls.push(sql);
    return {rows:sql.includes('SELECT status FROM rides')?[{status:'in_progress'}]:[]};
  },release(){}})};
  const admin={role:'admin',status:'active'};
  const id='RD-1234567890ABCD12';
  assert.equal((await adminManage(db,admin,{action:'delete-ride',id})).status,422);
  assert.deepEqual(calls,[]);
  assert.equal((await adminManage(db,admin,{action:'delete-ride',id,confirmId:id})).status,409);
  assert.equal(calls.at(-1),'ROLLBACK');
  assert.ok(calls.every(sql=>!sql.startsWith('DELETE')));
});
