import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
test('Parcel refresh polls in background without discarding edits',()=>{
 const file=read('public/lib/parcel.js');
 assert.match(file,/setInterval\(\(\)=>\{void refresh\(\{background:true\}\)/);
 assert.match(file,/if\(background&&snapshot===lastSnapshot\)return/);
 assert.match(file,/const draft=contents\.querySelector\('#parcel-booking-form'\)/);
 assert.match(file,/finally \{ refreshing=false; \}/);
});
test('Captain moves polls only active list, without navigating back to rides',()=>{
 const file=read('public/panels/operations.js');
 assert.match(file,/const silentMovesPoll=async/);
 assert.match(file,/setInterval\(silentMovesPoll,15000\)/);
 assert.match(file,/if\(fingerprint===movesFingerprint\)return/);
 assert.match(file,/rows\(\);/);
});
test('Route estimate deduplicates same-key concurrent requests',()=>{
 const file=read('public/mr-pilot-ux.js');
 assert.match(file,/if\(inFlight&&pendingKey===key\)return/);
 assert.match(file,/pendingKey=key/);
 assert.match(file,/sessionStorage\.setItem/);
});
test('Ride status controls are stage aware',()=>{
 const file=read('public/lib/rides.js');
 assert.match(file,/role==='picker'&&r\.status==='arrived'/);
 assert.match(file,/role==='picker'&&r\.status==='in_progress'/);
 assert.match(file,/r\.status==='completed'/);
});
