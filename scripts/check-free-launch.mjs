import { readFileSync, statSync } from 'node:fs';
import assert from 'node:assert/strict';
import { join } from 'node:path';

const root=process.cwd();
const read=path=>readFileSync(join(root,path));
for(const name of ['customer','captain']){
  const manifest=JSON.parse(read(`public/${name}.webmanifest`).toString());
  assert.equal(manifest.display,'standalone');
  assert(manifest.start_url.startsWith(name==='customer'?'/customer':'/picker'));
  assert(manifest.icons.length>=2);
  for(const icon of manifest.icons){
    const filename=`public${icon.src}`;
    assert(statSync(join(root,filename)).size>0, `${filename} must exist`);
  }
  console.log(`OK ${name} manifest and icons`);
}
const sw=read('public/moveroute-sw.js').toString();
assert(sw.includes("request.mode === 'navigate'"), 'Never cache signed-in page navigation');
assert(sw.includes('STATIC_ASSETS.has(url.pathname)'), 'Cache static allowlist only');
assert(!sw.includes('pushsubscriptionchange'), 'Push requires separate native/web setup');
console.log('OK service worker caches only allowlisted public assets');
const installer=read('public/app-install.js').toString();
assert(installer.includes('beforeinstallprompt'));
assert(installer.includes('navigator.onLine'));
console.log('OK install prompt and offline indicator hooks');
console.log('All free launch readiness checks passed. Device testing is still required.');
