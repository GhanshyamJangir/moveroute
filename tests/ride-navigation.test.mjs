import test from 'node:test';
import assert from 'node:assert/strict';
import {handleRideRequest} from '../lib/ride-api.js';
import {rideNavigationFocus} from '../public/lib/ride-navigation.js';

test('Customer navigation is locked from Captain search until the trip ends',()=>{
  for(const status of ['searching','offered','accepted','arrived','in_progress']){
    assert.equal(rideNavigationFocus('customer',[{status,id:'ride'}])?.id,'ride');
  }
  for(const status of ['awaiting_payment','scheduled','completed','cancelled']){
    assert.equal(rideNavigationFocus('customer',[{status,id:'ride'}]),null);
  }
});

test('Current offers and active trips lock Captain navigation',()=>{
  const now=Date.parse('2026-12-18T06:00:00Z');
  const offer={id:'ride',status:'offered',offer_expires_at:'2026-12-18T06:00:01Z'};
  assert.equal(rideNavigationFocus('picker',[offer],now)?.id,'ride');
  assert.equal(rideNavigationFocus('picker',[offer],now+1000),null);
  for(const status of ['accepted','arrived','in_progress']){
    assert.equal(rideNavigationFocus('picker',[{...offer,status}],now)?.id,'ride');
  }
  assert.equal(rideNavigationFocus('picker',[{...offer,status:'completed'}],now),null);
});

test('Background tab status checks are scoped to the signed-in participant',async()=>{
  const request=new Request('https://moveroute.test/api/ride-focus',{headers:{cookie:'moveroute_session='+'a'.repeat(64)}});
  for(const role of ['customer','picker','admin']){
    const db={query:async(sql,args)=>{
      if(sql.startsWith('SELECT a.id'))return {rows:[{id:'signed-in',role,status:'active'}]};
      assert.deepEqual(args,['signed-in']);
      assert.match(sql,role==='picker'?/o\.captain_id=\$1 AND o\.decision='offered'[\s\S]*o\.expires_at>now\(\)/:/customer_id=\$1.*in_progress/);
      return {rows:[{id:'ride',status:role==='picker'?'offered':'searching'}]};
    }};
    const response=await handleRideRequest(request,'ride-focus',db);
    assert.equal(response.status,role==='admin'?401:200);
    if(role!=='admin')assert.equal((await response.json()).ride.id,'ride');
  }
});
