import {inJaipur} from '../public/lib/jaipur-zone.js';

const cache=new Map();
const json=async url=>{
  const response=await fetch(url,{signal:AbortSignal.timeout(2800),headers:{Accept:'application/json'},cache:'no-store'});
  if(!response.ok)throw Error('Road route unavailable');
  return response.json();
};

async function findStop(address){
  const name=String(address||'').split(',')[0].trim();
  if(name.length<3)return null;
  const url=new URL('https://photon.komoot.io/api/');
  url.search=new URLSearchParams({q:name,countrycode:'IN',bbox:'75.62,26.72,75.98,27.06',limit:'5'});
  const normalize=text=>String(text||'').toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu,' ').trim();
  const expected=normalize(name);
  const result=await json(url);
  const matches=(result.features||[]).filter(feature=>{
    const [lng,lat]=feature.geometry?.coordinates||[];
    return inJaipur(lat,lng)&&[feature.properties?.name,feature.properties?.street].some(value=>normalize(value)===expected);
  });
  if(matches.length!==1)return null;
  const [lng,lat]=matches[0].geometry.coordinates;
  return {lat,lng};
}

export async function liveRoadRoute(id,leg,address,point){
  if(!point||!inJaipur(point.lat,point.lng))return null;
  const key=JSON.stringify([id,leg,address]);
  const previous=cache.get(key);
  if(previous&&Date.now()-previous.time<25_000)return previous.value;
  if(cache.size>=200)cache.delete(cache.keys().next().value);
  const known=await previous?.target;
  const latest=cache.get(key);
  if(latest&&Date.now()-latest.time<25_000)return latest.value;
  const targetLookup=known?Promise.resolve(known):findStop(address).catch(()=>null);
  const value=(async()=>{
    const target=await targetLookup;
    if(!target)return null;
    const url=new URL(`https://router.project-osrm.org/route/v1/driving/${point.lng},${point.lat};${target.lng},${target.lat}`);
    url.search=new URLSearchParams({overview:'full',geometries:'geojson',steps:'false'});
    const result=await json(url);
    const route=result.routes?.[0];
    const coordinates=route?.geometry?.coordinates;
    if(!Array.isArray(coordinates)||coordinates.length<2)return null;
    const step=Math.max(1,Math.ceil(coordinates.length/650));
    return {
      target,
      path:coordinates.filter((_,i)=>i%step===0||i===coordinates.length-1).map(([lng,lat])=>({lat,lng}))
    };
  })().catch(()=>null);
  cache.set(key,{time:Date.now(),value,target:targetLookup});
  return value;
}
