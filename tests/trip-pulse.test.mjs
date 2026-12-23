import {readFile} from 'node:fs/promises';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {inJaipur} from '../public/lib/jaipur-zone.js';
const src=await readFile(new URL('../app/api/trip-pulse/route.js',import.meta.url),'utf8');
function handler(user,query,position=async()=>Response.json({point:null,trip:null})){
  const get=Function('getDb','loadUser','withinLimit','inJaipur','liveTripPosition',
    src.replace(/^import .*$/gm,'').replace(/^export /gm,'')+';return GET')(
      ()=>({query}),async()=>user,async()=>true,inJaipur,position);
  return qs=>get(new Request('https://test.local/api/trip-pulse?'+qs));
}
const customer={id:'c',role:'customer',status:'active'};
test('Fleet and performance are only available to active admins',async()=>{
  for(const u of [null,customer,{...customer,role:'picker'},{role:'admin',status:'disabled'}]){
    const run=handler(u,()=>assert.fail('Database should not be accessed'));
    for(const mode of ['board','report'])assert.ok([401,403].includes((await run('mode='+mode)).status));
  }
});
test('Nearby accepts Jaipur only and returns aggregated availability',async()=>{
  const run=handler(customer,async(sql,params)=>{
    assert.deepEqual(params,[26.9,75.8]);assert.match(sql,/GROUP BY kind/);
    return {rows:[{kind:'bike',count:2,minutes:4}]};
  });
  assert.equal((await run('mode=nearby&lat=0&lng=0')).status,400);
  const response=await run('mode=nearby&lat=26.9&lng=75.8');
  assert.deepEqual(await response.json(),{vehicles:[{kind:'bike',count:2,minutes:4}]});
  assert.match(response.headers.get('cache-control'),/no-store/);
});
test('Live stream rejects invalid identifiers and cannot request road lookups',async()=>{
  const run=handler(customer);
  for(const arg of ['bad','RD-0123456789ABCDEF&road=1']){
    assert.equal((await run('mode=stream&map=1&id='+arg)).status,400);
  }
});
test('A stream for an inactive or unrelated trip closes without a GPS point',async()=>{
  let reads=0;
  const run=handler(customer,null,async(db,user)=>{assert.equal(user.id,'c');reads++;return Response.json({point:null,trip:null});});
  const r=await run('mode=stream&map=1&id=RD-0123456789ABCDEF');
  assert.equal(r.headers.get('content-type'),'text/event-stream');
  assert.match(await r.text(),/"point":null,"trip":null/);
  assert.equal(reads,1);
});
const live=await readFile(new URL('../public/lib/live-captain-map.js',import.meta.url),'utf8');
const {remainingRoad}=await import('data:text/javascript;base64,'+Buffer.from(await readFile(new URL('../public/lib/route-progress.js',import.meta.url))).toString('base64'));
const {monitor,guidedPoint}=Function('remainingRoad',live.slice(live.indexOf('const distance='),live.indexOf('function moveCaptain'))+';return {monitor,guidedPoint}')(remainingRoad);
const path=[{lat:26.91,lng:75.80},{lat:26.92,lng:75.80}];
test('Snapping keeps nearby points on the line but never forces a distant position onto it',()=>{
  const far={lat:26.915,lng:75.804};
  assert.equal(guidedPoint({path},{lat:26.915,lng:75.8001}).lng,75.8);
  assert.equal(guidedPoint({path},far),far);
});
test('Two fresh deviations trigger reroute, duplicate readings do not, returning clears the alert',()=>{
  const notice={hidden:true},host={querySelector:()=>notice},state={path,map:{},route:{time:20}};
  const point={lat:26.914,lng:75.805,measuredAt:10000};
  monitor(host,state,point);monitor(host,state,point);assert.equal(notice.hidden,true);
  monitor(host,state,{...point,measuredAt:15000});assert.equal(notice.hidden,false);assert.equal(state.route.time,0);
  monitor(host,state,{...point,lng:75.80,measuredAt:20000});assert.equal(notice.hidden,true);
});
test('Fast travel zooms out and proximity to the drop restores street zoom',()=>{
  const levels=[],state={path,map:{zoom:n=>levels.push(n)}},host={querySelector:()=>null};
  monitor(host,state,{lat:26.911,lng:75.8,measuredAt:1000});
  state.zoomAt=0;monitor(host,state,{lat:26.912,lng:75.8,measuredAt:6000});
  state.zoomAt=0;monitor(host,state,{lat:26.9199,lng:75.8,measuredAt:60000});
  assert.deepEqual(levels,[19,17,19]);
});
