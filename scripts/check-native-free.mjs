import{readFileSync,existsSync}from'node:fs';
const required=['native/customer/package.json','native/customer/capacitor.config.json','native/customer/www/index.html','native/captain/package.json','native/captain/capacitor.config.json','native/captain/www/index.html','public/native-bridge.js','app/api/native-device/route.js','db/native-devices.sql','lib/native-push.js'];
let problems=0;
for(const file of required){if(!existsSync(file)){console.error('Missing: '+file);problems++;}}
for(const name of ['customer','captain']){
 try{const config=JSON.parse(readFileSync(`native/${name}/capacitor.config.json`));
 if(!config.server?.url?.startsWith('https://')){console.error(name+': HTTPS server URL required');problems++;}
 if(!/^in\.moveroute\./.test(config.appId)){console.error(name+': unexpected app ID');problems++;}}
 catch(error){console.error(name+': '+error.message);problems++;}
}
console.log(problems?`Native setup: ${problems} problem(s)`:'Native scaffolds: static files/config OK. Android compilation and FCM still require local setup.');
process.exitCode=problems?1:0;
