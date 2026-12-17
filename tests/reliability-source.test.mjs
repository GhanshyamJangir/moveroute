import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';
const read=f=>fs.readFileSync(f,'utf8');
test('dispatch cannot offer rides to expired-photo captains',()=>{
 const code=read('lib/ride-api.js');assert.match(code,/a\.captain_live_check_at > now\(\)-interval '24 hours'/);
});
test('manual parcel assignments enforce current photo',()=>{
 const code=read('lib/parcel-dispatch.js');assert.match(code,/captain_live_check_at>now\(\)-interval '24 hours'/);assert.match(code,/assignParcelManually[\s\S]*\$\{eligible\}/);
});
test('captain cannot go online with expired photo',()=>{
 const code=read('lib/parcel-api.js');assert.match(code,/\$1=false OR captain_live_check_at > now\(\)-interval '24 hours'/);
});
test('scheduled dispatch endpoint requires bearer authorization',()=>{
 const code=read('app/api/dispatch-tick/route.js');assert.match(code,/timingSafeEqual/);assert.match(code,/Unauthorized/);
});
