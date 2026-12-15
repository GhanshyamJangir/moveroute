import {readFileSync,writeFileSync,existsSync} from 'node:fs';
const file='public/site.js';
if(!existsSync(file))throw Error('Run from the MoveRoute project root: public/site.js not found');
const source=readFileSync(file,'utf8');
if(!source.includes('renderCustomer')||!source.includes('renderPicker'))throw Error('Unsupported public/site.js; no changes applied');
const marker='/* MR_PROFILE_TOOLS_UI_V1 */';
if(source.includes(marker)){console.log('Profile tools already installed.');process.exit(0);}
const patch='\n'+marker+'\nif (["/customer","/picker"].includes(location.pathname)) {\n  import("/mr-profile-tools.js").catch(error=>console.warn("Profile tools enhancement unavailable",error));\n}\n';
writeFileSync(file,source.trimEnd()+'\n'+patch);
console.log('Installed: Captain Trip Tools in Profile + hidden manual Refresh buttons.');
