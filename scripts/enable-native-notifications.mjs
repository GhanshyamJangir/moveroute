// Safe, idempotent source integrations; intended for the user's CURRENT repo.
import {readFileSync,writeFileSync,existsSync} from 'node:fs';
const layout='app/layout.js';
if(!existsSync(layout))throw new Error('Open the MoveRoute project root first. Missing '+layout);
let page=readFileSync(layout,'utf8');
if(!page.includes('/native-bridge.js')){
  if(!page.includes('</body>'))throw new Error('Cannot safely find </body> in '+layout);
  page=page.replace('</body>','<script src="/native-bridge.js" defer></script>\n    </body>');
  writeFileSync(layout,page);
  console.log('Added native bridge to '+layout);
}else console.log('Native bridge already included');
const experience='lib/app-experience-api.js';
if(!existsSync(experience)){console.log('No app experience module: notification delivery integration skipped.');process.exit(0);}
let source=readFileSync(experience,'utf8');
if(source.includes("from './native-push.js'")){console.log('Push integration already present.');process.exit(0);}
const match=source.match(/export async function notify\([^\n]+\)\{[\s\S]*?\n\}/);
if(!match)throw new Error('Unknown notify() shape; leaving file unchanged. Integrate lib/native-push.js manually.');
const next=match[0].replace(/\n\}$/,"\n  await sendNativePush(db,people,title,body,{service,bookingId,eventType});\n}");
if(next===match[0])throw new Error('Push insertion failed; original file untouched');
source="import {sendNativePush} from './native-push.js';\n"+source.replace(match[0],next);
writeFileSync(experience,source);
console.log('Integrated optional Firebase push into '+experience);
