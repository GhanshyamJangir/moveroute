import {readFileSync,writeFileSync,existsSync,statSync} from 'node:fs';
import {resolve} from 'node:path';
const root=process.cwd();
const file=resolve(root,'public/site.js');
for(const name of ['public/site.js','public/mr-pilot-ux.js','public/mr-pilot-ux.css','app/api/ride-road-estimate/route.js','app/api/captain-vehicle/route.js']){
 const path=resolve(root,name);if(!existsSync(path)||!statSync(path).isFile())throw new Error('Missing '+name+'. Extract the ZIP in MoveRoute root. Nothing changed.');
}
let source=readFileSync(file,'utf8');
if(!source.includes('renderers')&&!source.includes('renderCustomer'))throw new Error('Unexpected public/site.js. No changes made.');
const marker='/* MR_PILOT_UX_V1 */';
if(source.includes(marker)){console.log('Already installed. No duplicate imports.');process.exit(0);}
source+=`\n${marker}\nif (['/customer','/picker'].includes(location.pathname)) {\n  import('/mr-pilot-ux.js').catch(error=>console.warn('Pilot UI module unavailable',error));\n}\n`;
writeFileSync(file,source);
console.log('Pilot UX loaded on Customer and Captain panels. No existing ride/payment/OTP source file overwritten.');
