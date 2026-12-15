import {readFileSync,writeFileSync,existsSync} from 'node:fs';
import {resolve} from 'node:path';
const root=process.cwd();
const rideFile=resolve(root,'public/lib/rides.js');
const mapFile=resolve(root,'public/lib/captain-idle-map.js');
const cssFile=resolve(root,'public/site.css');
for(const file of [rideFile,mapFile,cssFile])if(!existsSync(file))throw new Error(`Missing ${file}. Extract the previous Captain map update and run this from the repository root.`);
let ride=readFileSync(rideFile,'utf8');
let css=readFileSync(cssFile,'utf8');
const map=readFileSync(mapFile,'utf8');
if(!ride.includes('mountCaptainIdleMap')||!map.includes('mountCaptainIdleMap'))throw new Error('Captain map update is not installed. No files changed.');
const oldPresence=`function captainAvailability(soundArmed,online){return \`<section class="card ride-captain-presence"><div class="ride-presence-top"><strong>\${online?'Online':'Offline'}</strong><span class="ride-sound-status">\${soundArmed?'Sound on':'Sound off'}</span></div><div class="ride-action-row"><button type="button" class="button secondary ride-location-start">Share GPS</button><button type="button" class="button secondary ride-sound-enable">\${soundArmed?'Test buzzer':'Enable buzzer'}</button></div></section>\`;}`;
const newPresence=`function captainAvailability(soundArmed,online){return \`<details class="ride-captain-presence"><summary aria-label="Location and sound settings">⚙ Location & sound</summary><div class="ride-presence-top"><span>\${online?'Online':'Offline'}</span><span class="ride-sound-status">\${soundArmed?'Sound on':'Sound off'}</span></div><div class="ride-action-row"><button type="button" class="button secondary ride-location-start">Share GPS</button><button type="button" class="button secondary ride-sound-enable">\${soundArmed?'Test buzzer':'Enable buzzer'}</button></div></details>\`;}`;
if(!ride.includes('/* MR_COMPACT_CAPTAIN_2026 */')){
 if(!ride.includes(oldPresence))throw new Error('Unexpected Captain availability layout. No files changed: get latest rides.js for a safe merge.');
 ride=ride.replace(oldPresence,'/* MR_COMPACT_CAPTAIN_2026 */\n'+newPresence);
 const oldSound="if(armed){buzzer.ring();notice.textContent='Buzzer ready. Keep this page open for alerts.';}";
 if(ride.includes(oldSound))ride=ride.replace(oldSound,"if(armed){buzzer.ring();notice.textContent='';}");
 const oldOnline="notice.textContent=buzzer?.isArmed()?'Online · Buzzer ready. Share GPS.':'Online. Enable buzzer and share GPS.';";
 if(ride.includes(oldOnline))ride=ride.replace(oldOnline,"notice.textContent=buzzer?.isArmed()?'':'Sound is unavailable. Open Location & sound.';");
 // The initial foreground gesture may unlock Web Audio even when Captain was already online.
 const marker="  const alertedOffers=new Set();";
 if(!ride.includes(marker))throw new Error('Unsupported buzzer integration; no files changed.');
 ride=ride.replace(marker,`  if(role==='picker')root.addEventListener('pointerdown',()=>{if(!buzzer?.isArmed())void buzzer?.arm();},{once:true});\n${marker}`);
}
if(!css.includes('/* MR_COMPACT_MAP_CSS */'))css += `\n/* MR_COMPACT_MAP_CSS */\n.captain-app .ride-workspace{gap:5px}\n.captain-app .ride-workspace>.section-title{display:none}\n.captain-app .ride-workspace>.ride-message:empty{display:none}\n.captain-app .ride-workspace>.ride-message:not(:empty){font-size:.86rem;margin:2px 0}\n.captain-app .ride-captain-presence{margin:4px 0 8px;border:0;background:transparent;padding:0}\n.captain-app .ride-captain-presence>summary{list-style:none;cursor:pointer;display:inline-flex;justify-content:flex-end;width:100%;padding:5px 8px;color:#667587;font-size:.75rem}\n.captain-app .ride-captain-presence>summary::-webkit-details-marker{display:none}\n.captain-app .ride-captain-presence[open]{border:1px solid #e3e8ed;border-radius:12px;padding:7px;background:#fff}\n.captain-app .ride-captain-presence .ride-presence-top{font-size:.75rem;padding:4px}\n.captain-app .ride-captain-presence .ride-action-row{gap:6px;padding:3px}\n.captain-app .ride-captain-presence .ride-action-row button{flex:1;min-height:36px;font-size:.8rem;padding:6px}\n.captain-app .captain-idle-map{position:relative;margin:0 0 6px;border-radius:16px;box-shadow:none}\n.captain-app .captain-map-head{position:absolute;left:10px;right:10px;top:10px;z-index:500;pointer-events:none;border:0;padding:0}\n.captain-app .captain-map-head strong{display:none}\n.captain-app .captain-map-head a{margin-left:auto;pointer-events:auto;background:#fff;padding:8px 11px;border-radius:20px;box-shadow:0 2px 10px #0002;color:#162a3d;font-weight:700}\n.captain-app .captain-map-canvas{height:clamp(340px,63dvh,700px);background:#f1f3f5}\n.captain-app .captain-map-caption{display:none}\n.captain-app .ride-content>h3{margin:6px 0;font-size:1rem}\n.captain-app .ride-content>.ride-cards{gap:8px}\n@media(max-width:600px){.captain-app .captain-map-canvas{height:calc(100dvh - 270px);min-height:330px;max-height:680px}}\n`;
// Update map source only on compatible version.
let updatedMap=map;
if(!map.includes('/* MR_CRISP_MAP_2026 */')){
 if(!map.includes("setView([26.9124,75.7873],12)"))throw new Error('Unsupported map layout. No files changed.');
 updatedMap=map.replace("/* Idle Captain map.","/* MR_CRISP_MAP_2026 */\n/* Idle Captain map.");
 updatedMap=updatedMap.replace(`panel.innerHTML=\`<div class="captain-map-head"><strong>Nearby map</strong><a href="https://www.google.com/maps" target="_blank" rel="noopener">Open Google Maps</a></div>`,`panel.innerHTML=\`<div class="captain-map-head"><strong>Nearby map</strong><a href="https://www.google.com/maps" target="_blank" rel="noopener">Google Maps ↗</a></div>`);
 updatedMap=updatedMap.replace('setView([26.9124,75.7873],12)','setView(cacheLocation?[cacheLocation.lat,cacheLocation.lng]:[26.9124,75.7873],cacheLocation?16:13)');
 updatedMap=updatedMap.replace('maxZoom:18','maxZoom:19');
 updatedMap=updatedMap.replace("{radius:850,color,weight:2,fillColor:color,fillOpacity:.27}","{radius:550,color,weight:2,fillColor:color,fillOpacity:.12}");
 updatedMap=updatedMap.replace('map.setView([lat,lng],13)','map.setView([lat,lng],16)');
 updatedMap=updatedMap.replace("caption.textContent='Location on · Showing observed pickup demand (last 7 days).';","caption.textContent='';");
 updatedMap=updatedMap.replace("caption.textContent=zones.length?'Colour circles = past 7-day pickups (3+ per area), not a future-demand guarantee.':'No verified high-demand zones yet. Map shows your location.';","caption.textContent='';");
}
writeFileSync(rideFile,ride);
writeFileSync(mapFile,updatedMap);
writeFileSync(cssFile,css);
console.log('Captain compact foreground map, minimal text, and collapsible GPS/sound controls applied.');
console.log('Existing installed APK can load these web changes after Vercel deployment.');
