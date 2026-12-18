import test from 'node:test';
import assert from 'node:assert/strict';
import {metresBetween,validateDropLocation,DROP_MAX_DISTANCE_METRES,DROP_MAX_ACCURACY_METRES} from '../lib/ride-drop-geo.js';
import {parseDropPin} from '../public/lib/ride-drop-pin.js';

const now=Date.now();
const base={dropLat:26.9124,dropLng:75.7873,lat:26.9124,lng:75.7873,accuracy:22,capturedAt:now};
test('same location permits completion',()=>assert.equal(validateDropLocation(base,now).ok,true));
test('near destination permits completion',()=>assert.equal(validateDropLocation({...base,lat:26.9131},now).ok,true));
test('far destination rejects completion',()=>{
  const result=validateDropLocation({...base,lat:26.93},now);
  assert.equal(result.ok,false);
  assert.ok(result.distance>DROP_MAX_DISTANCE_METRES);
});
test('bad accuracy rejects completion',()=>assert.match(validateDropLocation({...base,accuracy:DROP_MAX_ACCURACY_METRES+1},now).error,/accuracy/));
test('stale GPS rejects completion',()=>assert.match(validateDropLocation({...base,capturedAt:now-35000},now).error,/outdated/));
test('future GPS timestamp rejects completion',()=>assert.equal(validateDropLocation({...base,capturedAt:now+10000},now).ok,false));
test('no GPS coordinates rejects completion',()=>assert.equal(validateDropLocation({...base,lat:undefined},now).ok,false));
test('unconfirmed drop location rejects completion',()=>{
  const result=validateDropLocation({...base,dropLat:null},now);
  assert.equal(result.ok,false);
  assert.match(result.error,/Request customer confirmation/);
});
test('distance is symmetric',()=>assert.ok(Math.abs(metresBetween(26.91,75.78,26.92,75.8)-metresBetween(26.92,75.8,26.91,75.78))<.001));
test('completion permits 199m and rejects 201m from the drop',()=>{
  const latitude=metres=>base.dropLat+metres*180/(Math.PI*6371000);
  assert.equal(validateDropLocation({...base,lat:latitude(199)},now).ok,true);
  assert.equal(validateDropLocation({...base,lat:latitude(201)},now).ok,false);
});
test('raw coordinates pin parses',()=>assert.deepEqual(parseDropPin('26.9124, 75.7873'),{lat:26.9124,lng:75.7873}));
test('Google Maps URL with @ parses',()=>assert.deepEqual(parseDropPin('https://www.google.com/maps/@26.9124,75.7873,15z'),{lat:26.9124,lng:75.7873}));
test('Google Maps q URL parses',()=>assert.deepEqual(parseDropPin('https://www.google.com/maps?q=26.9124%2C75.7873'),{lat:26.9124,lng:75.7873}));
test('Google Maps data pin parses',()=>assert.deepEqual(parseDropPin('https://www.google.com/maps/place/Jaipur/data=!3d26.9124!4d75.7873'),{lat:26.9124,lng:75.7873}));
test('invalid/out of bounds pin rejected',()=>{assert.equal(parseDropPin('hello world'),null);assert.equal(parseDropPin('100, 75.78'),null);});
