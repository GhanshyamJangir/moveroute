import test from 'node:test';
import assert from 'node:assert/strict';
import {handleParcelRequest} from '../lib/parcel-api.js';
import {liveTripPosition} from '../lib/captain-operations.js';
import {readFileSync} from 'node:fs';

const user={id:'captain1',role:'picker',status:'active'};
const origin='https://moveroute.test';
const request=body=>new Request(origin+'/api/parcel-presence',{method:'POST',headers:{origin,'content-type':'application/json',cookie:'moveroute_session='+'a'.repeat(64)},body:JSON.stringify({action:'location',lat:26.91,lng:75.8,...body})});
function fixture(){
  let latest=null,position=null,online=true,writes=0,queries=0;
  return {
    get writes(){return writes},get queries(){return queries},get position(){return position},set online(v){online=v},
    async query(sql,args){
      if(sql.startsWith('SELECT a.id'))return {rows:[user]};
      if(sql.includes('INSERT INTO request_limits'))return {rows:[{hits:2}]};
      if(sql.startsWith('UPDATE accounts SET captain_dues_blocked_at'))return {rowCount:0};
      queries++;
      assert.match(sql,/FOR UPDATE/);
      assert.match(sql,/captain_gps_measured_at<\$5::timestamptz/);
      assert.match(sql,/WHERE captain_id IN \(SELECT id FROM captain\)/);
      const measured=+args[4];
      const updated=online&&(latest===null||measured>latest);
      if(updated){latest=measured;position={lat:args[0],lng:args[1]};writes++;}
      return {rows:[{eligible:online,updated}]};
    }
  };
}
test('Fresh GPS is accepted, duplicate/older fixes are successful no-ops, offline remains blocked',async()=>{
  const db=fixture(),now=Date.now();
  for(const [time,expected] of [[now-1000,true],[now-1000,false],[now-2000,false],[now,true]]){
    const response=await handleParcelRequest(request({accuracy:8,measuredAt:time}),'parcel-presence',db);
    assert.equal(response.status,200);
    assert.deepEqual(await response.json(),{ok:true,locationUpdated:expected});
  }
  assert.equal(db.writes,2);
  db.online=false;
  assert.equal((await handleParcelRequest(request({accuracy:8,measuredAt:now+1}),'parcel-presence',db)).status,409);
});
test('Stale, future, absent, and inaccurate GPS never reach the write query',async()=>{
  const db=fixture(),now=Date.now();
  for(const body of [{measuredAt:now-60000},{measuredAt:now+60000},{},{measuredAt:now,accuracy:100},{measuredAt:now,accuracy:'bad'}]){
    assert.equal((await handleParcelRequest(request(body),'parcel-presence',db)).status,422);
  }
  assert.equal(db.queries,0);
});
test('Authenticated live trip map provides original GPS capture time for interpolation',async()=>{
  const time=new Date(Date.now()-2000).toISOString();
  const db={query:async(sql,args)=>{
    assert.match(sql,/captain_gps_measured_at AS "capturedAt"/);
    assert.match(sql,/t\.customer_id=\$2/);
    assert.equal(args[1],'customer1');
    return {rows:[{status:'accepted',lat:26.91,lng:75.8,pickup_lat:26.92,pickup_lng:75.8,drop_lat:26.93,drop_lng:75.8,updatedAt:new Date().toISOString(),capturedAt:time}]};
  }};
  const response=await liveTripPosition(db,{id:'customer1',role:'customer',status:'active'},new Request(origin+'/api/live-trip-position?id=RD-1234567890ABCDEF&map=1'));
  assert.equal((await response.json()).point.measuredAt,Date.parse(time));
});

test('Simulated moving fixes never move the captain back to a delayed or repeated point',async()=>{
  const db=fixture(),now=Date.now();
  const frames=[
    {lat:26.910,lng:75.800,measuredAt:now-12000,expected:true},
    {lat:26.912,lng:75.802,measuredAt:now-6000,expected:true},
    {lat:26.911,lng:75.801,measuredAt:now-9000,expected:false},
    {lat:26.913,lng:75.803,measuredAt:now,expected:true},
    {lat:26.912,lng:75.802,measuredAt:now,expected:false},
  ];
  for(const frame of frames){
    const response=await handleParcelRequest(request({...frame,accuracy:10}),'parcel-presence',db);
    assert.equal(response.status,200);
    assert.equal((await response.json()).locationUpdated,frame.expected);
  }
  assert.equal(db.writes,3);
  assert.deepEqual(db.position,{lat:26.913,lng:75.803});
});

test('Both GPS clients deduplicate successful captures without changing offer polling',()=>{
  const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
  const browser=read('public/lib/captain-location.js');
  const android=read('native/captain/android/app/src/main/java/in/moveroute/captain/CaptainTrackingService.java');
  assert.match(browser,/if\(!Number.isFinite\(measuredAt\)\)return/);
  assert.match(browser,/capturedAt<=lastSentCapture/);
  assert.match(browser,/lastSentCapture=capturedAt;display/);
  assert.match(android,/if\(measured<=lastUploadedMeasuredAt\)return/);
  assert.match(android,/status>=200&&status<300\)\{lastUploadedMeasuredAt=measured/);
  assert.match(android,/scheduleWithFixedDelay\(this::upload,0,6,TimeUnit.SECONDS\)/);
  assert.match(android,/scheduleWithFixedDelay\(this::pollOffer,0,6,TimeUnit.SECONDS\)/);
});

test('Searching count uses server offer totals, not a second request or stale nearby count',async()=>{
  const {searchProgress}=await import('../public/lib/ride-search-visual.js');
  const source=readFileSync(new URL('../public/lib/trip-tools.js',import.meta.url),'utf8');
  const body=source.slice(source.indexOf('export function searchingTools'),source.indexOf('export function enhanceActions')).replace('export function','function');
  const mapUpdates=[];
  const search=Function('updateRideSearchMap','searchProgress',body+';return searchingTools;')(
    (view,ride)=>mapUpdates.push(ride?.id),searchProgress);
  const label={textContent:''};
  const attrs={},styles={};
  const el={querySelector:()=>label,setAttribute:(k,v)=>attrs[k]=v,style:{setProperty:(k,v)=>styles[k]=v}};
  const view={querySelector:()=>el};
  search(view,{id:'ride1',search_requested:0,search_unanswered:0});
  assert.equal(label.textContent,'0 / 0');
  search(view,{id:'ride1',search_requested:25,search_unanswered:5});
  assert.equal(label.textContent,'5 / 25');
  assert.equal(styles['--search-progress'],'20%');
  search(view,{id:'ride2',search_requested:2,search_unanswered:1});
  assert.equal(label.textContent,'1 / 2');
  assert.deepEqual(mapUpdates,['ride1','ride1','ride2']);
  assert.equal(attrs['aria-valuenow'],'1');
});
