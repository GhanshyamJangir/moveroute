import test from 'node:test';
import assert from 'node:assert/strict';
import {rideFare,rideCancellationFee,chooseNearbyCaptain} from '../lib/ride-policy.js';
const s={bike_base:35,bike_per_km:10,bike_minimum:45,auto_base:55,auto_per_km:14,auto_minimum:69,cab_base:90,cab_per_km:20,cab_minimum:110,included_km:3,cancel_free_grace_seconds:120,cancel_percent:10,cancel_fee_cap:100};
test('minimum fare applies inside included km',()=>assert.equal(rideFare(s,'bike',1),45));
test('extra distance is charged per started km',()=>assert.equal(rideFare(s,'bike',4.1),55));
test('auto minimum fare',()=>assert.equal(rideFare(s,'auto',1),69));
test('cab extra km',()=>assert.equal(rideFare(s,'cab',5),130));
test('invalid ride type rejected',()=>assert.throws(()=>rideFare(s,'truck',3)));
test('searching and offered cancellation is free',()=>{
  assert.equal(rideCancellationFee(s,{status:'searching',fare:100}),0);
  assert.equal(rideCancellationFee(s,{status:'offered',fare:100}),0);
});
test('accepted inside grace is free',()=>assert.equal(rideCancellationFee(s,{status:'accepted',fare:200,accepted_at:new Date(1000000)},1000000+100000),0));
test('accepted outside grace is 10 percent',()=>assert.equal(rideCancellationFee(s,{status:'accepted',fare:200,accepted_at:new Date(1000000)},1000000+121000),20));
test('arrival fee is still capped at 10 percent',()=>assert.equal(rideCancellationFee(s,{status:'arrived',fare:200,accepted_at:new Date(1000000)},1000000+121000),20));
test('fee never exceeds Rs 100',()=>assert.equal(rideCancellationFee(s,{status:'arrived',fare:2000,accepted_at:new Date(1000000)},1000000+121000),100));
test('no fee after ride starts',()=>assert.equal(rideCancellationFee(s,{status:'in_progress',fare:100}),null));

test('nearest available captain with matching vehicle gets the offer',()=>{
  const ride={id:'R1',vehicle_type:'bike',pickup_lat:26.9,pickup_lng:75.8};
  const captains=[{id:'far',vehicle_type:'bike',captain_lat:26.95,captain_lng:75.8},{id:'close',vehicle_type:'bike',captain_lat:26.901,captain_lng:75.8},{id:'auto',vehicle_type:'auto',captain_lat:26.90001,captain_lng:75.8}];
  assert.equal(chooseNearbyCaptain(ride,captains,new Set(),new Set(),10).id,'close');
});
test('busy or already-attempted captain is excluded',()=>{
  const ride={id:'R1',vehicle_type:'bike',pickup_lat:26.9,pickup_lng:75.8};
  const captains=[{id:'one',vehicle_type:'bike',captain_lat:26.901,captain_lng:75.8},{id:'two',vehicle_type:'bike',captain_lat:26.902,captain_lng:75.8}];
  assert.equal(chooseNearbyCaptain(ride,captains,new Set(['one']),new Set(),10).id,'two');
  assert.equal(chooseNearbyCaptain(ride,captains,new Set(),new Set(['R1:one']),10).id,'two');
});
test('no offer beyond radius',()=>{
  const ride={id:'R1',vehicle_type:'cab',pickup_lat:26.9,pickup_lng:75.8};
  assert.equal(chooseNearbyCaptain(ride,[{id:'one',vehicle_type:'cab',captain_lat:27.9,captain_lng:75.8}],new Set(),new Set(),5),null);
});
