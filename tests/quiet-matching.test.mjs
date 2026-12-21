import test from 'node:test';
import assert from 'node:assert/strict';
import {handleRideRequest} from '../lib/ride-api.js';
import {handleAppExperience} from '../lib/app-experience-api.js';
delete process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
process.env.RIDE_BOOKING_ENABLED='true';
const id='RD-1234567890ABCDEF';
const headers={origin:'https://moveroute.test','content-type':'application/json',cookie:'moveroute_session='+'a'.repeat(64)};
async function scenario(action){
 const notifications=[],ride={id,status:action==='captain_cancel'?'accepted':'offered',customer_id:'customer',captain_id:'first',offer_expires_at:new Date(Date.now()+60000),vehicle_type:'bike',pickup_lat:26.9,pickup_lng:75.8,commission:12};
 const client={release(){},async query(sql,args=[]){
  if(sql.startsWith('SELECT * FROM rides'))return {rows:[ride]};
  if(sql.includes('SELECT captain_online AND'))return {rows:[{available:true,dues_allowed:true}]};
  if(sql.includes('INSERT INTO app_notifications'))notifications.push([args[1],args[4]]);
  if(sql.includes('SELECT * FROM ride_settings'))return {rows:[{max_search_km:5,offer_seconds:45}]};
  if(sql.includes('FROM rides WHERE status=\'offered\' AND offer_expires_at'))return {rows:[ride]};
  if(sql.includes('WHERE status=\'searching\'')&&sql.startsWith('SELECT id,customer_id'))return {rows:[ride]};
  if(sql.includes('SELECT a.id,a.vehicle_type'))return {rows:[{id:'second',vehicle_type:'bike',captain_lat:26.9,captain_lng:75.8}]};
  if(sql.startsWith("UPDATE rides SET status='offered'"))return {rows:[ride]};
  return {rows:[]};
 }};
 const db={connect:async()=>client,query:async sql=>({rows:sql.startsWith('SELECT a.id')?[{id:'first',role:'picker',status:'active'}]:sql.includes('INSERT INTO request_limits')?[{hits:2}]:[]})};
 const response=await handleRideRequest(new Request('https://moveroute.test/api/ride-action',{headers,method:'POST',body:JSON.stringify({id,action,reason:'Vehicle issue'})}),'ride-action',db);
 assert.equal(response.status,200,await response.text());
 return notifications;
}
test('Decline, timeout and second offer stay silent for customer but alert next Captain',async()=>{
 assert.deepEqual(await scenario('decline'),[['second','offered']]);
});
test('Accept sends exactly one customer notification',async()=>{
 assert.deepEqual((await scenario('accept')).filter(n=>n[0]==='customer'),[['customer','accepted']]);
});
test('Cancellation after acceptance still warns the customer',async()=>{
 assert.deepEqual((await scenario('captain_cancel')).filter(n=>n[0]==='customer'),[['customer','captain_cancelled']]);
});
test('Unread notification feed filters old matching events for customer only',async()=>{
 for(const role of ['customer','picker']){
  const db={query:async(sql,args)=>{if(sql.includes('FROM app_notifications')){assert.equal(args[1],role);assert.match(sql,/customer.*rides.*searching.*offered/);return {rows:[]}}return {rows:[{id:'person',role,status:'active'}]}}};
  assert.equal((await handleAppExperience(new Request('https://moveroute.test/api/app-notifications',{headers}),'app-notifications',db)).status,200);
 }
});
