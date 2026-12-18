import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';
const js=readFileSync('public/mr-profile-tools.js','utf8');const css=readFileSync('public/mr-profile-tools.css','utf8');
test('Active trip Help contains emergency calling and the existing live-share action',()=>{
  const rides=readFileSync('public/lib/rides.js','utf8');
  assert.match(rides,/ride-detail.*Trip details &amp; Help/);
  for(const feature of ['tel:112','tel:108','data-trip-share','data-trip-sos'])assert.ok(rides.includes(feature));
  assert.doesNotMatch(readFileSync('public/site.js','utf8'),/import '\/mr-free-tools.js'/);
});
test('no manual refresh buttons on Customer or Captain',()=>{for(const selector of ['.ride-refresh','.parcel-refresh','#refresh-jobs'])assert.ok(css.includes(selector));assert.match(js,/\['\/customer','\/picker'\]/);});
test('profile layout not a floating overlay',()=>assert.match(css,/position:static!important/));
