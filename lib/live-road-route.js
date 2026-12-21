import {routingOrigin} from "./bike-routing.js";
import {inJaipur} from '../public/lib/jaipur-zone.js';
const cache=new Map();
const json=async url=>{
  const response=await fetch(url,{signal:AbortSignal.timeout(2800),headers:{Accept:'application/json'},cache:'no-store'});
  if(!response.ok)throw Error('Road route unavailable');
  return response.json();
};
const normalize=text=>String(text||'').normalize('NFKC').toLowerCase()
  .replace(/[^\p{L}\p{M}\p{N}]+/gu,' ').trim();
const broadPlaces=new Set(['city','county','country','state','district','locality','postcode']);
const distanceM=(a,b)=>111195*Math.hypot(a.lat-b.lat,
  (a.lng-b.lng)*Math.cos(b.lat*Math.PI/180));
async function searchStops(query){
  const url=new URL('https://photon.komoot.io/api/');
  url.search=new URLSearchParams({q:query,countrycode:'IN',bbox:'75.62,26.72,75.98,27.06',limit:'12'});
  const result=await json(url);
  return (result.features||[]).flatMap(feature=>{
    const [lng,lat]=feature.geometry?.coordinates||[];
    const p=feature.properties||{};
    if(!inJaipur(lat,lng)||broadPlaces.has(p.type))return [];
    return [{lat,lng,labels:[p.name,p.street].map(normalize).filter(Boolean)}];
  });
}
async function findStop(address,bookedPin){
  const parts=String(address||'').split(',').map(part=>part.trim()).filter(Boolean);
  const name=parts[0];
  if(!name||name.length<3)return null;
  const hasPin=bookedPin&&inJaipur(bookedPin.lat,bookedPin.lng);
  const variants=[name];
  if(hasPin&&parts.length>1)variants.push(parts.slice(0,4).join(', '));
  const groups=await Promise.all(variants.map(query=>searchStops(query).catch(()=>[])));
  const names=parts.slice(0,4).map(normalize).filter(part=>part.length>2);
  const matches=new Map();
  for(const stop of groups.flat()){
    const exact=stop.labels.some(label=>names.includes(label));
    const distance=hasPin?distanceM(stop,bookedPin):Infinity;
    // Use the booking pin to check independently geocoded stops.
    if(hasPin?(exact?distance>250:distance>80):!exact)continue;
    const key=stop.lat+','+stop.lng;
    if(!matches.has(key))matches.set(key,{lat:stop.lat,lng:stop.lng,distance});
  }
  const ordered=[...matches.values()].sort((a,b)=>a.distance-b.distance);
  if(!ordered.length||(!hasPin&&ordered.length!==1))return null;
  const {lat,lng}=ordered[0];
  return {lat,lng};
}
export async function liveRoadRoute(id,leg,address,point,bookedPin=null,plannedOrigin=null){
  if(!plannedOrigin&&(!point||!inJaipur(point.lat,point.lng)))return null;
  const key=JSON.stringify([id,leg,address,bookedPin,plannedOrigin]);
  const previous=cache.get(key);
  if(previous&&Date.now()-previous.time<25_000)return previous.value;
  const known=await previous?.target;
  const latest=cache.get(key);
  if(latest&&Date.now()-latest.time<25_000)return latest.value;
  const targetLookup=known?Promise.resolve(known):findStop(address,bookedPin).catch(()=>null);
  const value=(async()=>{
    const [target,origin]=await Promise.all([
      targetLookup,
      plannedOrigin?findStop(plannedOrigin.address,plannedOrigin.pin):point
    ]);
    if(!target||!origin)return null;
    const url=new URL(`${routingOrigin()}/route/v1/driving/${origin.lng},${origin.lat};${target.lng},${target.lat}`);
    url.search=new URLSearchParams({overview:'full',geometries:'geojson',steps:'false'});
    const result=await json(url);
    const coordinates=result.routes?.[0]?.geometry?.coordinates;
    if(!Array.isArray(coordinates)||coordinates.length<2)return null;
    const step=Math.max(1,Math.ceil(coordinates.length/650));
    const path=coordinates.filter((_,i)=>i%step===0||i===coordinates.length-1)
      .map(([lng,lat])=>({lat,lng}));
    if(!path.every(p=>Number.isFinite(p.lat)&&Number.isFinite(p.lng)))return null;
    return {target,path};
  })().catch(()=>null);
  if(cache.size>=200)cache.delete(cache.keys().next().value);
  cache.set(key,{time:Date.now(),value,target:targetLookup});
  return value;
}
