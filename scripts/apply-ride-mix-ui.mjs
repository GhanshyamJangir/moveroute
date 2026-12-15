import {readFileSync,writeFileSync,existsSync} from 'node:fs';
import {resolve} from 'node:path';
const root=process.cwd(),site=resolve(root,'public/site.js');
const js=resolve(root,'public/ride-mix-ui.js'),css=resolve(root,'public/ride-mix-ui.css');
if(![site,js,css].every(existsSync))throw new Error('Run from MoveRoute project ROOT after extracting ZIP. No files updated.');
let source=readFileSync(site,'utf8');
if(!source.includes('renderers')||!source.includes('renderCustomer'))throw new Error('Unexpected site.js structure, no edits made.');
const marker='/* MR_RIDE_MIX_UI_2026 */';
if(!source.includes(marker)){
 source+='\n'+marker+'\nif (["/customer","/picker"].includes(location.pathname)) {\n  import("/ride-mix-ui.js").catch(error=>console.warn("Ride UI enhancement unavailable",error));\n}\n';
 writeFileSync(site,source);
 console.log('Added progressive UI module import.');
}else console.log('Already installed; no duplicate import added.');
console.log('No API, payment, Android, native, or database files changed.');
