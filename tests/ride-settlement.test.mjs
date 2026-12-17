import test from 'node:test';
import assert from 'node:assert/strict';
import {createHmac} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {bookingCommission,passPricePaise,paymentMatches,payFromBalance,razorpayWebhook,recordCollectedRide,validSignature} from '../lib/ride-settlement.js';

test('Captain page emits the profile mount point',()=>{
  const page=readFileSync(new URL('../public/panels/operations.js',import.meta.url),'utf8');
  assert.match(page,/id="captain-profile-menu"/);
  assert.match(page,/mountCaptainProfile\(profileRoot.querySelector\('#captain-profile-menu'\)\)/);
});

test('Ride pass is ₹35, Parcel pass is ₹21, and an active matching pass locks ₹3 commission',()=>{
  assert.equal(passPricePaise('daily_pass'),3500);
  assert.equal(passPricePaise('parcel_pass'),2100);
  assert.equal(passPricePaise('toString'),null);
  const now=Date.parse('2026-12-17T06:00:00Z');
  const booking={base_commission:20,commission:3};
  assert.equal(bookingCommission(booking,'2026-12-17T06:00:01Z',now),3);
  assert.equal(bookingCommission(booking,'2026-12-17T06:00:00Z',now),20);
  assert.equal(bookingCommission(booking,null,now),20);
});

test('A wallet pass can take a zero balance negative and touches only its own expiry',async()=>{
  let amount=0;
  let expiry='';
  const db={connect:async()=>({query:async(sql,args)=>{
    if(sql.startsWith('SELECT drive_pass_until'))return {rows:[{drive_pass_until:null,parcel_pass_until:null}]};
    if(sql.startsWith('SELECT id FROM razorpay_orders'))return {rows:[]};
    if(sql.startsWith('INSERT INTO captain_ledger'))amount+=args[3];
    if(sql.startsWith('UPDATE accounts'))expiry=sql;
    if(sql.startsWith('SELECT COALESCE'))return {rows:[{amount}]};
    return {rows:[]};
  },release(){}})};
  const result=await payFromBalance(db,{id:'captain',role:'picker',status:'active'},{purpose:'parcel_pass'});
  assert.deepEqual(await result.json(),{ok:true,debitedPaise:2100,balancePaise:-2100});
  assert.match(expiry,/SET parcel_pass_until=/);
  assert.match(expiry,/24 hours/);
});

test('Ride Pass reports the debit and resulting balance, and a repeated purchase cannot debit again',async()=>{
  let amount=5000;
  const account={drive_pass_until:null};
  const db={connect:async()=>({query:async(sql,args)=>{
    if(sql.startsWith('SELECT drive_pass_until'))return {rows:[account]};
    if(sql.startsWith('INSERT INTO captain_ledger'))amount+=args[3];
    if(sql.startsWith('UPDATE accounts SET drive_pass_until'))account.drive_pass_until=new Date(Date.now()+86400000);
    if(sql.startsWith('SELECT COALESCE'))return {rows:[{amount}]};
    return {rows:[]};
  },release(){}})};
  const captain={id:'captain',role:'picker',status:'active'};
  const purchase={purpose:'daily_pass'};
  assert.deepEqual(await (await payFromBalance(db,captain,purchase)).json(),{ok:true,debitedPaise:3500,balancePaise:1500});
  assert.equal((await payFromBalance(db,captain,purchase)).status,409);
  assert.equal(amount,1500);
});

test('Cash debits commission and online fare credits only net earnings',async()=>{
  const entries=[];
  const db={query:async(sql,args)=>{
    if(sql.startsWith('SELECT drive_pass_until'))return {rows:[{}]};
    if(sql.startsWith('INSERT INTO captain_ledger'))entries.push(args.slice(1));
    return {rows:[]};
  }};
  const ride={id:'RD-0123456789ABCDEF',captain_id:'captain',fare:100,commission:3};
  await recordCollectedRide(db,ride,'cash');
  await recordCollectedRide(db,ride,'razorpay','order_abc');
  assert.deepEqual(entries,[['RD-0123456789ABCDEF','ride_commission',-300],['order_abc','online_ride_earnings',9700]]);
});

test('Checkout refuses wrong order, amounts, currency and uncaptured payments',()=>{
  const order={id:'order_abc',amount_paise:3500};
  const payment={id:'pay_abc',order_id:order.id,status:'captured',captured:true,currency:'INR',amount:3500};
  assert.equal(paymentMatches(order,payment),true);
  for(const change of [{amount:3400},{currency:'USD'},{order_id:'order_other'},{status:'authorized'},{captured:false}]){
    assert.equal(paymentMatches(order,{...payment,...change}),false);
  }
});

test('Signed duplicate capture applies one dues credit',async t=>{
  const secret='test-webhook-secret';
  const previous=process.env.RAZORPAY_WEBHOOK_SECRET;
  process.env.RAZORPAY_WEBHOOK_SECRET=secret;
  t.after(()=>{if(previous===undefined)delete process.env.RAZORPAY_WEBHOOK_SECRET;else process.env.RAZORPAY_WEBHOOK_SECRET=previous;});
  const order={id:'order_abc',amount_paise:3500,purpose:'commission_due',captain_id:'captain',payment_id:null};
  const payment={id:'pay_abc',order_id:order.id,status:'captured',captured:true,currency:'INR',amount:3500};
  const body=JSON.stringify({event:'payment.captured',payload:{payment:{entity:payment}}});
  const signature=createHmac('sha256',secret).update(body).digest('hex');
  let credits=0;
  const db={connect:async()=>({query:async(sql,args)=>{
    if(sql.startsWith('SELECT * FROM razorpay_orders'))return {rows:[order]};
    if(sql.startsWith('SELECT drive_pass_until'))return {rows:[{}]};
    if(sql.startsWith('INSERT INTO captain_ledger'))credits+=args[3];
    if(sql.startsWith('UPDATE razorpay_orders'))order.payment_id=args[1];
    return {rows:[]};
  },release(){}})};
  const request=signature=>new Request('https://moveroute.test/api/razorpay-webhook',{
    method:'POST',body,headers:{'x-razorpay-signature':signature}
  });
  assert.equal(validSignature(secret,body+' ',signature),false);
  assert.equal((await razorpayWebhook(db,request('0'.repeat(64)))).status,403);
  assert.equal((await razorpayWebhook(db,request(signature))).status,200);
  assert.equal((await razorpayWebhook(db,request(signature))).status,200);
  assert.equal(credits,3500);
});
