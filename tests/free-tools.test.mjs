import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
test('free addon uses no paid API keys or external libraries',async()=>{
 const src=await readFile(new URL('../public/mr-free-tools.js',import.meta.url),'utf8');
 assert.match(src,/tel:112/);
 assert.match(src,/\/api\/ride-list/);
 assert.doesNotMatch(src,/GOOGLE_MAPS_API_KEY|STRIPE_SECRET_KEY|eval\(/);
 assert.match(src,/post\('\/api\/ride-safety',\{action:'share',rideId:current\.id\}\)/);
 assert.match(src,/navigator\.share\(\{title:[^,]+,text:message,url\}\)/);
});
