import assert from 'node:assert/strict';
import test from 'node:test';
import {handleRideRequest} from '../lib/ride-api.js';

const id='RD-1234567890ABCDEF';
function fixture({profile=true,pendingOnline=false,userId='captain',role='picker',prepaid=false}={}){
  const ride={id,status:'completed',captain_id:'captain',customer_id:'customer',fare:30,commission:6,
    payment_status:prepaid?'collected':'pending',payment_method:prepaid?'wallet':'cash',wait_fee_paise:prepaid?300:0};
  const writes=[],queries=[];
  const client={query:async(sql,args=[])=>{
    queries.push([sql,args]);
    if(sql.startsWith('SELECT * FROM rides'))return {rows:[ride]};
    if(sql.startsWith('SELECT id FROM razorpay_orders'))return {rows:pendingOnline?[{id:'pending'}]:[]};
    if(sql.startsWith('SELECT 1 FROM captain_payment_profiles')){
      assert.deepEqual(args,['captain']);return {rows:profile?[{}]:[]};
    }
    if(sql.startsWith('SELECT drive_pass_until'))return {rows:[{}]};
    if(sql.startsWith('INSERT INTO captain_ledger'))writes.push(['ledger',...args]);
    if(sql.startsWith('UPDATE rides SET payment_method')){
      writes.push(['paid',...args]);ride.payment_status='collected';ride.payment_method=args[0];
    }
    if(sql.startsWith('UPDATE rides SET adjustment_paid_at')){
      writes.push(['adjustment',...args]);ride.adjustment_paid_at=new Date().toISOString();ride.adjustment_payment_method=args[1];
    }
    return {rows:[]};
  },release(){}};
  const db={connect:async()=>client,query:async sql=>{
    if(sql.startsWith('SELECT a.id'))return {rows:[{id:userId,role,status:'active'}]};
    if(sql.includes('INSERT INTO request_limits'))return {rows:[{hits:2}]};
    if(sql.startsWith('SELECT r.id,r.pickup_address'))return {rows:[]};
    throw Error('Unexpected query: '+sql);
  }};
  const send=(payload={})=>handleRideRequest(new Request('https://moveroute.test/api/ride-action',{
    method:'POST',headers:{origin:'https://moveroute.test','content-type':'application/json',cookie:'moveroute_session='+'a'.repeat(64)},
    body:JSON.stringify({id,action:'collect_payment',...payload})
  }),'ride-action',db);
  return {send,writes,queries,ride};
}

test('Cash only record manually confirmed direct collection and debit commission once',async t=>{
  const firebase=process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  delete process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  t.after(()=>{if(firebase!==undefined)process.env.FIREBASE_SERVICE_ACCOUNT_JSON=firebase;});
  for(const method of ['cash']){
    const f=fixture({profile:method==='upi'});
    const response=await f.send({paymentMethod:method,paymentReceived:true});
    assert.equal(response.status,200);
    assert.equal((await response.json()).paymentStatus,'collected');
    assert.deepEqual(f.writes,[['ledger','captain',id,'ride_commission',-600],['paid',method,id]]);
    assert.equal(f.queries.some(([sql])=>sql.includes('FROM captain_payment_profiles')),method==='upi');
    assert.equal((await f.send({paymentMethod:method,paymentReceived:true})).status,409);
    assert.equal(f.writes.length,2);
  }
});

test('No collection without explicit receipt, valid method, authorization or when legacy checkout is pending',async()=>{
  for(const [opts,payload,expected] of [
    [{},{paymentMethod:'cash'},422],
    [{profile:true},{paymentMethod:'upi',paymentReceived:true},409],
    [{profile:false},{paymentMethod:'upi',paymentReceived:true},409],
    [{},{paymentMethod:'razorpay',paymentReceived:true},409],
    [{},{paymentMethod:'wallet',paymentReceived:true},409],
    [{pendingOnline:true},{paymentMethod:'upi',paymentReceived:true},409],
    [{userId:'other'},{paymentMethod:'upi',paymentReceived:true},403],
    [{userId:'customer',role:'customer'},{paymentMethod:'upi',paymentReceived:true},409]
  ]){
    const f=fixture(opts),response=await f.send(payload);
    assert.equal(response.status,expected,JSON.stringify(payload));
    assert.deepEqual(f.writes,[]);
  }
});

test('Cash for outstanding prepaid ride adjustment does not debit commission twice',async()=>{
  const f=fixture({prepaid:true});
  assert.equal((await f.send({paymentMethod:'cash',paymentReceived:true})).status,200);
  assert.deepEqual(f.writes,[['adjustment',id,'cash']]);
  assert.equal((await f.send({paymentMethod:'cash',paymentReceived:true})).status,409);
});
