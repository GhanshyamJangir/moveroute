process.env.MR_ROUTING_ORIGIN='https://routing.invalid';
import assert from 'node:assert/strict';
import test from 'node:test';
import {remainingRoad} from '../public/lib/route-progress.js';
import {liveRoadRoute} from '../lib/live-road-route.js';
import {canHandleMoves} from '../public/lib/move-eligibility.js';

test('Road line starts at the Captain and remains trimmed through GPS jitter',()=>{
  const path=[{lat:26.91,lng:75.81},{lat:26.91,lng:75.82},{lat:26.92,lng:75.82}];
  const pickup=remainingRoad(path,{lat:26.91,lng:75.815},0);
  assert.ok(Math.abs(pickup.path[0].lng-75.815)<1e-9);
  const later=remainingRoad(path,{lat:26.915,lng:75.82},pickup.progress);
  assert.equal(later.path.length,2);
  assert.deepEqual(later.path.at(-1),path.at(-1));
  const jitter=remainingRoad(path,{lat:26.91,lng:75.817},later.progress);
  assert.equal(jitter.progress,later.progress);
  assert.deepEqual(jitter.path,later.path);
});

test('Fallback routes to the independently matched address and shares recent route results',async t=>{
  const provider=t.mock.method(globalThis,'fetch',async url=>{
    if(url.hostname==='photon.komoot.io')return Response.json({features:[{
      geometry:{coordinates:[75.82,26.92]},properties:{name:'Jaipur Hospital'}
    }]});
    assert.equal(url.hostname,'routing.invalid');
    assert.match(url.pathname,/75\.81,26\.91;75\.82,26\.92$/);
    return Response.json({routes:[{geometry:{coordinates:[[75.81,26.91],[75.82,26.92]]}}]});
  });
  const point={lat:26.91,lng:75.81};
  const call=()=>liveRoadRoute('RD-FALLBACK','pickup','Jaipur Hospital, Jaipur',point);
  const [route,cached]=await Promise.all([call(),call()]);
  assert.deepEqual(route.path,[point,{lat:26.92,lng:75.82}]);
  assert.deepEqual(cached,route);
  assert.equal(provider.mock.callCount(),2);
});

test('Only registered auto and truck Captains are eligible for Moves',()=>{
  for(const type of ['auto','mini_truck','big_truck'])assert.equal(canHandleMoves(type),true);
  for(const type of ['bike','cab','tuktuk',null,undefined])assert.equal(canHandleMoves(type),false);
});

test('OpenStreetMap fallback selects the matching stop near the booked pin, even with multiple street results',async t=>{
  const feature=(lng,lat,street)=>({geometry:{coordinates:[lng,lat]},properties:{street,type:'house'}});
  const provider=t.mock.method(globalThis,'fetch',async url=>{
    if(url.hostname==='photon.komoot.io')return Response.json({features:[
      feature(75.85,26.94,'Tonk Road'),
      feature(75.8202,26.9202,'Tonk Road')
    ]});
    assert.match(url.pathname,/75\.81,26\.91;75\.8202,26\.9202$/);
    return Response.json({routes:[{geometry:{coordinates:[[75.81,26.91],[75.8202,26.9202]]}}]});
  });
  const point={lat:26.91,lng:75.81},pin={lat:26.92,lng:75.82};
  const route=await liveRoadRoute('RD-STREET','pickup','112, Tonk Road, Jaipur',point,pin);
  assert.deepEqual(route.target,{lat:26.9202,lng:75.8202});
  assert.deepEqual(route.path.at(-1),route.target);
  const calls=provider.mock.callCount();
  assert.equal(await liveRoadRoute('RD-DISTANT','pickup','112, Tonk Road, Jaipur',point,{lat:26.99,lng:75.9}),null);
  assert.equal(provider.mock.callCount()-calls,2);
});

test('Without Captain GPS the fallback can draw an independently geocoded planned route',async t=>{
  t.mock.method(globalThis,'fetch',async url=>{
    if(url.hostname==='photon.komoot.io'){
      const pickup=url.searchParams.get('q').startsWith('Jaipur Hospital');
      return Response.json({features:[{
        geometry:{coordinates:pickup?[75.81,26.91]:[75.82,26.92]},
        properties:{name:pickup?'Jaipur Hospital':'Tonk Road'}
      }]});
    }
    assert.match(url.pathname,/75\.81,26\.91;75\.82,26\.92$/);
    return Response.json({routes:[{geometry:{coordinates:[[75.81,26.91],[75.82,26.92]]}}]});
  });
  const pickup={lat:26.91,lng:75.81},drop={lat:26.92,lng:75.82};
  const road=await liveRoadRoute('RD-PLANNED','planned','Tonk Road, Jaipur',null,drop,{
    address:'Jaipur Hospital, Jaipur',pin:pickup
  });
  assert.deepEqual(road.path,[pickup,drop]);
});
