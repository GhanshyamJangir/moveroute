import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {planRideOffers} from '../lib/ride-broadcast-policy.js';
import {searchGeometry,searchProgress} from '../public/lib/ride-search-visual.js';
import {handleRideRequest} from '../lib/ride-api.js';

const ride={id:'RD-1234567890ABCDEF',vehicle_type:'bike',pickup_lat:26.9,pickup_lng:75.8,search_radius_m:0,search_slots:0};
const captain=(id,meters,vehicle_type='bike')=>({id,vehicle_type,captain_lat:ride.pickup_lat+meters/111195,captain_lng:ride.pickup_lng});
const group=(prefix,count,meters)=>Array.from({length:count},(_,i)=>captain(prefix+i,meters+i));
const select=(r,pool,attempts=[],busy=[])=>planRideOffers(r,pool,new Set(busy),attempts);

test('All 20 eligible Captains within 500m receive the first offer; vehicle and busy exclusions apply',()=>{
  const pool=[...group('a',20,200),captain('busy',100),captain('auto',100,'auto'),captain('outside',510)];
  const first=select(ride,pool,[],['busy']);
  assert.equal(first.radius,500);
  assert.equal(first.slots,20);
  assert.deepEqual(first.chosen.map(c=>c.id),group('a',20,200).map(c=>c.id));
  const attempts=first.chosen.map(c=>({captain_id:c.id,decision:'offered'}));
  assert.deepEqual(select({...ride,search_radius_m:500,search_slots:20},pool,attempts).chosen,[]);
});
test('Only five replacement offers when three decline and two expire; other fifteen stay pending',()=>{
  const initial=group('a',20,200),next=group('b',10,700);
  const offers=initial.map((c,i)=>({captain_id:c.id,decision:i<3?'declined':i<5?'expired':'offered'}));
  const r={...ride,search_radius_m:500,search_slots:20};
  const replacement=select(r,[...initial,...next],offers);
  assert.equal(replacement.radius,1000);
  assert.equal(replacement.slots,20);
  assert.deepEqual(replacement.chosen.map(c=>c.id),next.slice(0,5).map(c=>c.id));
  offers.push(...replacement.chosen.map(c=>({captain_id:c.id,decision:'offered'})));
  assert.equal(select({...r,search_radius_m:1000},next,offers).chosen.length,0);
  offers[5].decision='declined';
  const later=select({...r,search_radius_m:1000},next,offers);
  assert.deepEqual(later.chosen.map(c=>c.id),['b5']);
});
test('Empty radius increments in 500m passes; no offer outside 4km and no retry after timeout',()=>{
  const pool=[captain('far',4100)];
  let r={...ride};
  for(let expected=500;expected<=4000;expected+=500){
    const p=select(r,pool);
    assert.equal(p.radius,expected);
    assert.equal(p.chosen.length,0);
    r={...r,search_radius_m:p.radius,search_slots:p.slots};
  }
  const p=select(r,[captain('new',3990),captain('expired',200),...pool],[{captain_id:'expired',decision:'expired'}]);
  assert.deepEqual(p.chosen.map(c=>c.id),['new']);
  assert.equal(p.radius,4000);
});
test('When there are too few eligible replacements, expand gradually without exceeding initial slots',()=>{
  const attempts=[{captain_id:'A',decision:'declined'},{captain_id:'B',decision:'expired'}];
  let r={...ride,search_radius_m:500,search_slots:2};
  const first=select(r,[captain('C',850),captain('D',1400),captain('E',1450)],attempts);
  assert.deepEqual(first.chosen.map(c=>c.id),['C']);
  attempts.push({captain_id:'C',decision:'offered'});
  r={...r,search_radius_m:first.radius};
  const second=select(r,[captain('C',850),captain('D',1400),captain('E',1450)],attempts);
  assert.equal(second.radius,1500);
  assert.deepEqual(second.chosen.map(c=>c.id),['D']);
});
test('Progress uses cumulative recipients and combined declined/expired count; honeycomb stays in radius',()=>{
  assert.deepEqual(searchProgress({search_requested:58,search_unanswered:38,search_radius_m:1500}),
    {total:58,unanswered:38,radius:1500,percent:38/58*100});
  const center={lat:26.9,lng:75.8};
  let previous=0;
  for(let radius=500;radius<=4000;radius+=500){
    const g=searchGeometry(center,radius);
    assert.ok(g.cells.length>previous);
    previous=g.cells.length;
    for(const cell of g.cells)for(const p of cell){
      const m=Math.hypot((p.lat-center.lat)*111195,(p.lng-center.lng)*111195*Math.cos(center.lat*Math.PI/180));
      assert.ok(m<=radius+.001);
    }
  }
});

// Exercise the real API's transaction paths with a deterministic in-memory DB
// emulating the advisory lock. This is not a substitute for a PostgreSQL test.
function mockDispatchDb(pool){
  const state={...ride,status:'searching',customer_id:'customer',captain_id:null,fare:40,commission:8};
  const offers=new Map(),notices=[],events=[];
  let tail=Promise.resolve(),time=Date.now();
  const result=(rows=[])=>({rows,rowCount:rows.length});
  const db={state,offers,notices,events,advance:ms=>{time+=ms;},query:async(sql,args)=>{
    if(sql.startsWith('SELECT a.id,a.role'))return result([{id:db.viewer,role:'picker',status:'active'}]);
    if(sql.startsWith('INSERT INTO request_limits'))return result([{hits:2}]);
    throw Error('Unexpected pool query: '+sql);
  },connect:async()=>{
    let release;
    return {release(){if(release)release();},query:async(sql,args=[])=>{
      if(sql==='BEGIN')return result();
      if(sql.includes('pg_advisory_xact_lock')){
        const prior=tail;tail=new Promise(resolve=>{release=resolve;});await prior;return result();
      }
      if(['ROLLBACK','COMMIT'].includes(sql)){release?.();release=null;return result();}
      if(sql.startsWith("UPDATE ride_offers o SET decision='withdrawn'"))return result();
      if(sql.startsWith("UPDATE ride_offers o SET decision='expired'")){
        for(const o of offers.values())if(o.decision==='offered'&&+o.expires_at<=time)o.decision='expired';
        return result();
      }
      if(sql.includes("WHERE status='scheduled'"))return result();
      if(sql.includes('FROM ride_settings'))return result([{offer_seconds:45}]);
      if(sql.includes('status,search_radius_m,search_slots FROM rides')){
        const open=[...offers.values()].filter(o=>o.decision==='offered').length;
        return result(['searching','offered'].includes(state.status)&&(!state.search_slots||state.search_slots>open)?[{...state}]:[]);
      }
      if(sql.startsWith('SELECT a.id,a.vehicle_type'))return result(pool);
      if(sql.startsWith('SELECT captain_id FROM rides'))return result([...offers.values()].filter(o=>o.decision==='offered').map(o=>({captain_id:o.captain_id})));
      if(sql.startsWith('SELECT ride_id,captain_id,decision'))return result([...offers.values()]);
      if(sql.startsWith('SELECT clock_timestamp()+'))return result([{expires_at:new Date(time+args[0]*1000)}]);
      if(sql.startsWith('INSERT INTO ride_offers')){
        for(const id of args[1]){
          assert.ok(!offers.has(id));
          offers.set(id,{ride_id:args[0],captain_id:id,expires_at:args[2],decision:'offered'});
        }
        return result();
      }
      if(sql.startsWith('SELECT count(*)::int AS count,max(expires_at)')){
        const open=[...offers.values()].filter(o=>o.decision==='offered');
        return result([{count:open.length,expires_at:open.length?new Date(Math.max(...open.map(o=>+o.expires_at))):null}]);
      }
      if(sql.startsWith('UPDATE rides SET status=$1,captain_id=NULL')){
        Object.assign(state,{status:args[0],captain_id:null,offer_expires_at:args[1],search_radius_m:args[2],search_slots:args[3]});return result();
      }
      if(sql.startsWith('UPDATE rides SET updated_at'))return result();
      if(sql.startsWith('INSERT INTO app_notifications')){notices.push(args);return result();}
      if(sql.startsWith('INSERT INTO ride_events')){events.push(args);return result();}
      if(sql.startsWith('SELECT * FROM rides WHERE id='))return result([{...state}]);
      if(sql.startsWith('SELECT decision,expires_at')){
        const o=offers.get(args[1]);return result(o?[{...o,valid:+o.expires_at>time}]:[]);
      }
      if(sql.startsWith('SELECT captain_online AND'))return result([{available:true,dues_allowed:true}]);
      if(sql.startsWith('SELECT EXISTS(SELECT 1 FROM parcels')||sql.startsWith('SELECT EXISTS(SELECT 1 FROM rides'))return result([{busy:false}]);
      if(sql.startsWith('UPDATE rides SET base_commission')){state.captain_id=args[2];return result();}
      if(sql.startsWith("UPDATE ride_offers SET decision=CASE")){
        for(const o of offers.values())if(o.decision==='offered')o.decision=o.captain_id===args[1]?'accepted':'withdrawn';
        return result();
      }
      if(sql.startsWith("UPDATE ride_offers SET decision='declined'")){offers.get(args[1]).decision='declined';return result();}
      if(sql.startsWith('UPDATE rides SET status=$1,captain_id=CASE')){state.status=args[0];return result();}
      throw Error('Unexpected transaction query: '+sql);
    }};
  }};
  return db;
}
const apiRequest=(route,body)=>new Request('https://moveroute.test/api/'+route,{method:'POST',headers:{
  cookie:'moveroute_session='+'a'.repeat(64),origin:'https://moveroute.test','content-type':'application/json'
},body:JSON.stringify(body)});
test('API dispatch fills vacancies and serializes competing accepts; losing Captain gets conflict',async()=>{
  const previous=process.env.RIDE_BOOKING_ENABLED;process.env.RIDE_BOOKING_ENABLED='true';
  try{
    const db=mockDispatchDb([...group('a',20,200),...group('b',8,650)]);
    db.viewer='a0';
    const dispatch=await handleRideRequest(apiRequest('ride-dispatch',{}),'ride-dispatch',db);
    assert.equal(dispatch.status,200);
    assert.equal(db.offers.size,20);
    assert.equal(db.state.captain_id,null);
    const response=await handleRideRequest(apiRequest('ride-action',{id:ride.id,action:'decline'}),'ride-action',db);
    assert.equal(response.status,200);
    assert.equal(db.offers.size,21);
    assert.equal(db.offers.get('a0').decision,'declined');
    assert.equal(db.offers.get('b0').decision,'offered');
    assert.equal(db.state.search_radius_m,1000);
    const act=async viewer=>{
      const scoped={...db,query:async(sql,args)=>{
        if(sql.startsWith('SELECT a.id,a.role'))return {rows:[{id:viewer,role:'picker',status:'active'}]};
        return db.query(sql,args);
      }};
      return handleRideRequest(apiRequest('ride-action',{id:ride.id,action:'accept'}),'ride-action',scoped);
    };
    const responses=await Promise.all([act('a1'),act('b0')]);
    assert.deepEqual(responses.map(r=>r.status).sort(),[200,409]);
    assert.equal(db.state.status,'accepted');
    assert.equal([...db.offers.values()].filter(o=>o.decision==='accepted').length,1);
    assert.equal([...db.offers.values()].filter(o=>o.decision==='offered').length,0);
    assert.equal(db.offers.get(db.state.captain_id).decision,'accepted');
  }finally{if(previous===undefined)delete process.env.RIDE_BOOKING_ENABLED;else process.env.RIDE_BOOKING_ENABLED=previous;}
});
