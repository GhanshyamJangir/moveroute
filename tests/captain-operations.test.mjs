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
    return {rows:sql.startsWith('SELECT status,payment_status,archived_at FROM rides')?[{status:'in_progress'}]:[]};
  },release(){}})};
  const admin={role:'admin',status:'active'};
  const id='RD-1234567890ABCD12';
  assert.equal((await adminManage(db,admin,{action:'delete-ride',id})).status,422);
  assert.deepEqual(calls,[]);
  assert.equal((await adminManage(db,admin,{action:'delete-ride',id,confirmId:id})).status,409);
  assert.equal(calls.at(-1),'ROLLBACK');
  assert.ok(calls.every(sql=>!sql.startsWith('DELETE')));
});

test('Tracking map keeps booking pins available without fresh GPS and switches legs after pickup',async()=>{
  const pickup={lat:26.91,lng:75.81},drop={lat:26.92,lng:75.82};
  const owner={role:'customer',status:'active',id:'customer'};
  const updatedAt='2026-12-17T04:00:00Z';
  let trip;
  const db={query:async(sql,[,customerId,stages])=>{
    assert.match(sql,/LEFT JOIN accounts/);
    assert.match(sql,/interval '90 seconds'/);
    assert.match(sql,/t\.customer_id=\$2/);
    assert.ok(stages.includes(trip.status));
    return {rows:customerId===owner.id?[trip]:[]};
  }};
  for(const [id,before,after] of [
    ['RD-1234567890ABCD12','arrived','in_progress'],
    ['MP-1234567890ABCD12','accepted','picked_up']
  ]){
    const req=new Request('https://moveroute.test/api/live-trip-position?map=1&id='+id);
    trip={status:before,pickup_lat:'26.91',pickup_lng:'75.81',drop_lat:'26.92',drop_lng:'75.82',lat:null,lng:null};
    assert.deepEqual(await (await liveTripPosition(db,owner,req)).json(),{point:null,trip:{pickup,drop,leg:'pickup'}});
    Object.assign(trip,{status:after,lat:'26.91',lng:'75.81',updatedAt});
    assert.deepEqual(await (await liveTripPosition(db,owner,req)).json(),{point:{...pickup,updatedAt},trip:{pickup,drop,leg:'drop'}});
    assert.deepEqual(await (await liveTripPosition(db,{...owner,id:'other'},req)).json(),{point:null,trip:null});
  }
});

test('Captain navigation map exposes only the signed-in Captain’s assigned active ride',async()=>{
  const id='RD-1234567890ABCD12';
  const captain={role:'picker',status:'active',id:'captain'};
  const req=new Request('https://moveroute.test/api/live-trip-position?map=1&id='+id);
  const db={query:async(sql,[rideId,owner,stages])=>{
    assert.match(sql,/t\.captain_id=\$2/);
    assert.equal(rideId,id);
    assert.deepEqual(stages,['accepted','arrived','in_progress']);
    const trip={status:'in_progress',pickup_lat:26.91,pickup_lng:75.81,drop_lat:26.92,drop_lng:75.82,lat:null,lng:null};
    return {rows:owner==='captain'?[trip]:[]};
  }};
  const own=await (await liveTripPosition(db,captain,req)).json();
  assert.equal(own.trip.leg,'drop');
  assert.deepEqual(own.trip.drop,{lat:26.92,lng:75.82});
  const other=await (await liveTripPosition(db,{...captain,id:'different-captain'},req)).json();
  assert.deepEqual(other,{point:null,trip:null});
  assert.equal((await liveTripPosition(db,{...captain,status:'suspended'},req)).status,403);
});

test('A settled ride is archived without deleting its payment or ride records',async()=>{
  const id='RD-0123456789ABCDEF',calls=[];
  const db={connect:async()=>({query:async(sql,args)=>{
    calls.push([sql,args]);
    if(sql.startsWith('SELECT status'))return {rows:[{status:'completed',payment_status:'collected'}]};
    if(sql.includes('AS settled'))return {rows:[{pending:false,settled:true}]};
    return {rows:[]};
  },release(){}})};
  const response=await adminManage(db,{role:'admin',status:'active'},{action:'delete-ride',id,confirmId:id});
  assert.deepEqual(await response.json(),{ok:true,archived:true});
  assert.ok(calls.some(([sql])=>sql.startsWith('UPDATE rides SET archived_at')));
  assert.ok(calls.every(([sql])=>!/^DELETE FROM (rides|captain_ledger|razorpay_orders)/.test(sql)));
});

test('Cancelled rides with pending orders can be archived while other pending removals and unrefunded captures stay blocked',async()=>{
  const id='RD-0123456789ABCDEF';
  const admin={role:'admin',status:'active'};
  for(const [status,pending,captured,expected] of [
    ['cancelled',true,false,200],['completed',true,false,409],['cancelled',false,true,409]
  ]){
    const calls=[];
    const db={connect:async()=>({query:async(sql)=>{
      calls.push(sql);
      if(sql.startsWith('SELECT status'))return {rows:[{status,payment_status:'pending'}]};
      if(sql.includes('AS settled'))return {rows:[{pending,settled:true}]};
      if(sql.includes("o.purpose='ride_prepaid'"))return {rows:captured?[{amount_paise:5000}]:[]};
      return {rows:[]};
    },release(){}})};
    const response=await adminManage(db,admin,{action:'delete-ride',id,confirmId:id});
    assert.equal(response.status,expected);
    assert.equal(calls.some(sql=>sql.startsWith('UPDATE rides SET archived_at')),expected===200);
    assert.ok(!calls.some(sql=>/^DELETE FROM (rides|captain_ledger|razorpay_orders)/.test(sql)));
  }
});
