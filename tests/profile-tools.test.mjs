import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';
const js=readFileSync('public/mr-profile-tools.js','utf8');const css=readFileSync('public/mr-profile-tools.css','utf8');
test('Captain tools relocate into profile',()=>{assert.match(js,/profile\.append\(tools\)/);assert.match(js,/location\.pathname==='\/picker'/);});
test('no manual refresh buttons on Customer or Captain',()=>{for(const selector of ['.ride-refresh','.parcel-refresh','#refresh-jobs'])assert.ok(css.includes(selector));assert.match(js,/\['\/customer','\/picker'\]/);});
test('profile layout not a floating overlay',()=>assert.match(css,/position:static!important/));
