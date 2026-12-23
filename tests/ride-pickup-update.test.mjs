import assert from 'node:assert/strict';
import test from 'node:test';
import {createHash,createCipheriv,randomBytes} from 'node:crypto';
import {pickupWaitClock,pickupWaitPaise} from '../public/lib/ride-trip-fare.js';
import {handleRideRequest} from '../lib/ride-api.js';

test('Both screens use the same countdown and positive overtime without a running charge',()=>{
  const arrived='2026-12-19T05:00:00Z',t=Date.parse(arrived);
  for(const [elapsed,text,overtime] of [[-5000,'3:00',false],[0,'3:00',false],[179999,'0:01',false],
    [180000,'+0:00',true],[181000,'+0:01',true],[240000,'+1:00',true],[360000,'+3:00',true]]){
    assert.deepEqual(pickupWaitClock(arrived,t+elapsed),{text,overtime});
  }
  assert.deepEqual(pickupWaitClock(null,t),{text:'—',overtime:false});
  assert.equal(pickupWaitPaise('bike',arrived,t+239999),0);
  assert.equal(pickupWaitPaise('bike',arrived,t+240000),150);
});

test('Waiting charge notification is sent only after the assigned Captain verifies the OTP',async t=>{
  const secret='test-only-secret-'.repeat(3);
  const previous=process.env.PARCEL_CODE_SECRET;
  const firebase=process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  process.env.PARCEL_CODE_SECRET=secret;
  delete process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  t.after(()=>{
    if(previous===undefined)delete process.env.PARCEL_CODE_SECRET;else process.env.PARCEL_CODE_SECRET=previous;
    if(firebase===undefined)delete process.env.FIREBASE_SERVICE_ACCOUNT_JSON;else process.env.FIREBASE_SERVICE_ACCOUNT_JSON=firebase;
  });
  const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',createHash('sha256').update(secret).digest(),iv);
  const encrypted=Buffer.concat([iv,cipher.update('123456'),cipher.final(),cipher.getAuthTag()]).toString('base64');
  const id='RD-1234567890ABCDEF';
  const ride={id,status:'arrived',captain_id:'captain',customer_id:'customer',vehicle_type:'bike',
    pickup_arrived_at:new Date(Date.now()-310000).toISOString(),pickup_code_encrypted:encrypted,code_attempts:0};
  const notifications=[],feeUpdates=[];
  const client={query:async(sql,args)=>{
    if(sql.startsWith('SELECT * FROM rides'))return {rows:[ride]};
    if(sql.startsWith('UPDATE rides SET status=$1')){feeUpdates.push(args[4]);ride.status=args[0];}
    if(sql.includes('INSERT INTO app_notifications'))notifications.push(args);
    return {rows:[]};
  },release(){}};
  const db={query:async sql=>{
    if(sql.startsWith('SELECT a.id'))return {rows:[{id:'captain',role:'picker',status:'active'}]};
    if(sql.includes('INSERT INTO request_limits'))return {rows:[{hits:2}]};
    throw Error('Unexpected query: '+sql);
  },connect:async()=>client};
  const send=code=>handleRideRequest(new Request('https://moveroute.test/api/ride-action',{
    method:'POST',headers:{origin:'https://moveroute.test','content-type':'application/json',cookie:'moveroute_session='+'a'.repeat(64)},
    body:JSON.stringify({id,action:'start',code})
  }),'ride-action',db);
  assert.equal((await send('000000')).status,422);
  assert.deepEqual(notifications,[]);
  assert.deepEqual(feeUpdates,[]);
  const response=await send('123456');
  assert.equal(response.status,200);
  assert.deepEqual(feeUpdates,[300]);
  const customer=notifications.find(n=>n[1]==='customer');
  assert.equal(customer[4],'in_progress');
  assert.equal(customer[6],'Pickup waiting charge: ₹3.00 · 2 paid min.');
  assert.equal(notifications.find(n=>n[1]==='captain')[6],'');
  assert.equal((await send('123456')).status,409);
  assert.equal(notifications.length,2);
});

test('Completed customer rides derive duration from the first start and completion events, not payment time',async()=>{
  const id='RD-1234567890ABCDEF';
  const db={query:async(sql,args)=>{
    if(sql.startsWith('SELECT a.id'))return {rows:[{id:'customer',role:'customer',status:'active',phone:'9999999999'}]};
    if(sql.includes('SELECT r.*,')&&sql.includes('c.name customer_name')){
      assert.match(sql,/r\.customer_id=\$1/);assert.deepEqual(args,['customer']);
      assert.match(sql,/MIN\(e\.created_at\) FILTER \(WHERE e\.status='completed'\)/);
      assert.match(sql,/MIN\(e\.created_at\) FILTER \(WHERE e\.status='in_progress'\)/);
      assert.match(sql,/AS trip_duration_seconds/);
      return {rows:[{id,status:'completed',customer_id:'customer',captain_id:'captain',distance_km:'4.50',trip_duration_seconds:713}]};
    }
    if(sql.includes('ride_settings'))return {rows:[{}]};
    if(sql.includes('customer_wallet'))return {rows:[{balance:0,balance_paise:0}]};
    throw Error('Unexpected query: '+sql);
  }};
  // The normal visibility code decrypts customer OTPs; legacy test row has no OTP,
  // so provide a real fixture encrypted with a temporary key.
  const previous=process.env.PARCEL_CODE_SECRET;
  const secret='completion-test-secret-'.repeat(3);process.env.PARCEL_CODE_SECRET=secret;
  const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',createHash('sha256').update(secret).digest(),iv);
  const encrypted=Buffer.concat([iv,cipher.update('123456'),cipher.final(),cipher.getAuthTag()]).toString('base64');
  const query=db.query;
  db.query=async(...args)=>{const result=await query(...args);if(args[0].includes('SELECT r.*,')&&args[0].includes('c.name customer_name'))result.rows[0].pickup_code_encrypted=encrypted;return result;};
  try{
    const response=await handleRideRequest(new Request('https://moveroute.test/api/ride-list',{headers:{cookie:'moveroute_session='+'a'.repeat(64)}}),'ride-list',db);
    assert.equal(response.status,200);
    const data=await response.json();
    assert.equal(data.rides[0].trip_duration_seconds,713);
    assert.equal(data.rides[0].distance_km,'4.50');
    assert.ok(Number.isFinite(data.serverNow));
  }finally{if(previous===undefined)delete process.env.PARCEL_CODE_SECRET;else process.env.PARCEL_CODE_SECRET=previous;}
});
