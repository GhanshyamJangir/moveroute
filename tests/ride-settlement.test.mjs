import test from 'node:test';
import assert from 'node:assert/strict';
import {createHmac} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {bookingCommission,checkoutStatus,createCheckout,passPricePaise,paymentMatches,payFromBalance,razorpayWebhook,recordCollectedRide,validSignature} from '../lib/ride-settlement.js';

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

test('Captured prepayment confirms a booking once and never restarts a cancelled booking',async t=>{
  const secret='test-prepayment-webhook';
  const previous=process.env.RAZORPAY_WEBHOOK_SECRET;
  process.env.RAZORPAY_WEBHOOK_SECRET=secret;
  t.after(()=>{if(previous===undefined)delete process.env.RAZORPAY_WEBHOOK_SECRET;else process.env.RAZORPAY_WEBHOOK_SECRET=previous;});
  for(const initialStatus of ['awaiting_payment','cancelled']){
    const order={id:'order_prepay',payer_id:'customer',ride_id:'RD-0123456789ABCDEF',purpose:'ride_prepaid',amount_paise:4500};
    const ride={id:order.ride_id,status:initialStatus};
    let updates=0;
    const db={connect:async()=>({query:async(sql,args)=>{
      if(sql.startsWith('SELECT * FROM razorpay_orders'))return {rows:[order]};
      if(sql.startsWith('SELECT * FROM rides'))return {rows:[ride]};
      if(sql.startsWith('UPDATE rides')){ride.status=args[1];updates++;}
      if(sql.startsWith('UPDATE razorpay_orders'))order.payment_id=args[1];
      assert.doesNotMatch(sql,/INSERT INTO captain_ledger/);
      return {rows:[]};
    },release(){}})};
    async function capture(status,amount){
      const entity={id:'pay_prepay',order_id:order.id,currency:'INR',status,captured:status==='captured',amount};
      const body=JSON.stringify({event:'payment.captured',payload:{payment:{entity}}});
      return razorpayWebhook(db,new Request('https://moveroute.test/api/razorpay-webhook',{
        method:'POST',body,headers:{'x-razorpay-signature':createHmac('sha256',secret).update(body).digest('hex')}
      }));
    }
    assert.equal((await capture('authorized',4500)).status,409);
    assert.equal((await capture('captured',4400)).status,409);
    assert.equal(ride.status,initialStatus);
    assert.equal((await capture('captured',4500)).status,200);
    assert.equal((await capture('captured',4500)).status,200);
    assert.equal(updates,1);
    assert.equal(ride.status,initialStatus==='cancelled'?'cancelled':'searching');
  }
});

test('Pass checkout uses the signed-in mobile number and recovered status is scoped to the payer',async t=>{
  const settings={RAZORPAY_KEY_ID:'rzp_test_sample',RAZORPAY_KEY_SECRET:'secret',RAZORPAY_WEBHOOK_SECRET:'webhook'};
  const previous=Object.fromEntries(Object.keys(settings).map(key=>[key,process.env[key]]));
  Object.assign(process.env,settings);
  t.after(()=>{
    for(const [key,value] of Object.entries(previous)){
      if(value===undefined)delete process.env[key];
      else process.env[key]=value;
    }
  });
  const vendor=t.mock.method(globalThis,'fetch',async(url,options)=>{
    assert.equal(url,'https://api.razorpay.com/v1/orders');
    assert.equal(JSON.parse(options.body).amount,3500);
    return Response.json({id:'order_pass',currency:'INR',amount:3500});
  });
  const owner={id:'captain',role:'picker',status:'active',phone:'9876543210',name:'Captain'};
  const db={
    query:async(sql,args)=>({rows:args[1]===owner.id?[{id:'order_pass',amount_paise:3500,payment_id:'pay_pass'}]:[]}),
    connect:async()=>({query:async sql=>({rows:sql.startsWith('SELECT drive_pass_until')?[{}]:[]}),release(){}})
  };
  const response=await createCheckout(db,owner,{purpose:'daily_pass',phone:'1111111111'});
  assert.deepEqual((await response.json()).prefill,{contact:'+919876543210',name:'Captain'});
  assert.equal((await checkoutStatus(db,{...owner,id:'another-account'},{orderId:'order_pass'})).status,404);
  assert.deepEqual(await (await checkoutStatus(db,owner,{orderId:'order_pass'})).json(),{paid:true});
  assert.equal(vendor.mock.callCount(),1);
});

test('Directly paid rides reject new customer gateway checkouts while Captain dues stay payable',async t=>{
  const credentials={RAZORPAY_KEY_ID:'rzp_test_stub',RAZORPAY_KEY_SECRET:'stub',RAZORPAY_WEBHOOK_SECRET:'stub'};
  const previous=Object.fromEntries(Object.keys(credentials).map(name=>[name,process.env[name]]));
  Object.assign(process.env,credentials);
  t.after(()=>{
    for(const [name,value] of Object.entries(previous)){
      if(value===undefined)delete process.env[name];
      else process.env[name]=value;
    }
  });
  const rideId='RD-0123456789ABCDEF';
  const db={connect:async()=>({query:async sql=>{
    if(sql.startsWith('SELECT * FROM rides'))return {rows:[{captain_id:'captain',fare:100,payment_status:'pending'}]};
    if(sql.startsWith('SELECT drive_pass_until'))return {rows:[{}]};
    if(sql.includes('AS amount'))return {rows:[{amount:-750}]};
    return {rows:[]};
  },release(){}})};
  const gateway=t.mock.method(globalThis,'fetch',async(url,options)=>{
    assert.match(url,/\/orders$/);
    assert.equal(JSON.parse(options.body).amount,750);
    return Response.json({id:'order_dues',amount:750,currency:'INR'});
  });
  const customer={id:'customer',role:'customer',status:'active'};
  for(const purpose of ['wallet_topup','ride_fare','ride_prepaid']){
    const result=await createCheckout(db,customer,{rideId,purpose,amountPaise:10000});
    assert.equal(result.status,403);
  }
  assert.equal(gateway.mock.callCount(),0);
  const captain={id:'captain',role:'picker',status:'active'};
  assert.equal((await createCheckout(db,captain,{purpose:'commission_due'})).status,201);
  assert.equal(gateway.mock.callCount(),1);
});
