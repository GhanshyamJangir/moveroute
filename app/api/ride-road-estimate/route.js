import {getDb} from '../../../lib/db.js';
import {loadUser,withinLimit} from '../../../lib/auth.js';
export const runtime='nodejs';
export const dynamic='force-dynamic';
const cache=new Map();
const placeCache=new Map();
const number=(value,min,max)=>{if(value==null||String(value).trim()==='')return null;const n=Number(value);return Number.isFinite(n)&&n>=min&&n<=max?n:null;};
const getJson=async(url)=>{
  const response=await fetch(url,{headers:{'Accept':'application/json','User-Agent':'MoveRoutePilot/1.0 (road-distance calculator)'},signal:AbortSignal.timeout(9500),cache:'no-store'});
  if(!response.ok)throw new Error('Route provider unavailable');
  return response.json();
};
function placeFromFeature(feature){
  const [lng,lat]=feature.geometry?.type==='Point'&&Array.isArray(feature.geometry.coordinates)?feature.geometry.coordinates:[];
  const latitude=number(lat,-90,90),longitude=number(lng,-180,180);
  const p=feature.properties||{};
  const label=[...new Set([p.name,p.street,p.district,p.city||p.county,p.state].filter(Boolean))].join(', ');
  return latitude!==null&&longitude!==null&&label?{label,lat:latitude,lng:longitude}:null;
}
async function findPlaces(query,lat,lng,limit){
  const url=new URL('https://photon.komoot.io/api/');
  url.searchParams.set('q',query);
  url.searchParams.set('countrycode','IN');
  url.searchParams.set('limit',String(limit));
  if(lat!==null&&lng!==null){
    url.searchParams.set('lat',String(lat));
    url.searchParams.set('lon',String(lng));
  }
  const data=await getJson(url);
  return [...new Map((data.features||[]).map(placeFromFeature).filter(Boolean).map(place=>[place.label,place])).values()];
}
async function roadRoute(lat,lng,destination){
  const result=await getJson(`https://router.project-osrm.org/route/v1/driving/${lng},${lat};${destination.lng},${destination.lat}?overview=simplified&geometries=geojson&alternatives=false&steps=false`);
  const match=result.routes?.[0];
  if(!match||!Number.isFinite(match.distance)||match.distance<=0)return null;
  const points=match.geometry?.coordinates||[];
  return {
    distanceKm:Math.max(.1,Math.ceil(match.distance/100)/10),
    etaMinutes:Math.max(1,Math.ceil(match.duration/60)),
    destinationMatch:destination.label,
    routeCoordinates:points.filter((_,index)=>index===points.length-1||index%Math.max(1,Math.ceil(points.length/450))===0).map(([x,y])=>[y,x]),
    provider:'pilot-road-routing'
  };
}
async function captainRoute(db,user,rideId,request){
  if(user?.role!=='picker')return Response.json({error:'Captain login required.'},{status:401});
  const {rows:[ride]}=await db.query(`SELECT pickup_lat,pickup_lng,drop_lat,drop_lng,drop_address FROM rides
    WHERE id=$1 AND captain_id=$2 AND status IN ('offered','accepted','arrived','in_progress')`,[rideId,user.id]);
  const lat=number(ride?.pickup_lat,-90,90),lng=number(ride?.pickup_lng,-180,180);
  if(lat===null||lng===null)return Response.json({error:'Assigned ride route unavailable.'},{status:404});
  const dropLat=number(ride.drop_lat,-90,90),dropLng=number(ride.drop_lng,-180,180);
  const key=JSON.stringify([rideId,lat,lng,dropLat,dropLng,ride.drop_address]);
  const cached=cache.get(key);
  if(cached&&Date.now()-cached.time<600_000)return Response.json(cached.value);
  if(!await withinLimit(db,request,'captain-road-route',30,user.id))return Response.json({error:'Too many route requests.'},{status:429});
  const destination=dropLat!==null&&dropLng!==null
    ? {lat:dropLat,lng:dropLng,label:ride.drop_address}
    : (await findPlaces(ride.drop_address,lat,lng,1))[0];
  const value=destination&&await roadRoute(lat,lng,destination);
  if(!value)return Response.json({error:'Road route unavailable.'},{status:422});
  if(cache.size>=300)cache.delete(cache.keys().next().value);
  cache.set(key,{time:Date.now(),value});
  return Response.json(value,{headers:{'Cache-Control':'private, no-store'}});
}
export async function GET(request){
  try{
    const db=getDb(),user=await loadUser(db,request);
    const params=new URL(request.url).searchParams;
    const rideId=params.get('rideId');
    if(rideId)return await captainRoute(db,user,rideId,request);
    if(user?.role!=='customer')return Response.json({error:'Customer login required.'},{status:401});
    const query=(params.get('q')||'').trim().slice(0,120);
    if(query.length<3)return Response.json({places:[]});
    const lat=number(params.get('lat'),-90,90),lng=number(params.get('lng'),-180,180);
    const key=JSON.stringify([query.toLowerCase(),lat?.toFixed(2),lng?.toFixed(2)]);
    const cached=placeCache.get(key);
    if(cached&&Date.now()-cached.time<300_000)return Response.json({places:cached.places});
    if(!await withinLimit(db,request,'ride-place-search',100,user.id))return Response.json({error:'Too many searches. Type the address or retry shortly.'},{status:429});
    const places=await findPlaces(query,lat,lng,6);
    if(placeCache.size>=200)placeCache.delete(placeCache.keys().next().value);
    placeCache.set(key,{time:Date.now(),places});
    return Response.json({places},{headers:{'Cache-Control':'private, no-store'}});
  }catch{
    return Response.json({error:'Location suggestions unavailable. You can type the address.'},{status:503});
  }
}
export async function POST(request){
  try{
    const user=await loadUser(getDb(),request);
    if(!user||user.role!=='customer')return Response.json({error:'Customer login required.'},{status:401});
    const body=await request.json();
    const lat=number(body.pickupLat,-90,90),lng=number(body.pickupLng,-180,180);
    const destination=String(body.destination||'').trim().slice(0,240);
    if(lat===null||lng===null||destination.length<5)return Response.json({error:'Allow pickup GPS and enter a destination.'},{status:400});
    const selectedLat=number(body.destinationLat,-90,90),selectedLng=number(body.destinationLng,-180,180);
    const selected=selectedLat!==null&&selectedLng!==null?{lat:selectedLat,lng:selectedLng,label:destination}:null;
    const key=JSON.stringify([lat,lng,selected?.lat,selected?.lng,destination.toLowerCase()]);
    const now=Date.now();
    if(cache.has(key)&&now-cache.get(key).time<10*60*1000)return Response.json(cache.get(key).value);
    if(!await withinLimit(getDb(),request,'road-route',16,user.id))return Response.json({error:'Too many route requests. Try again shortly.'},{status:429});
    // Public best-effort routing endpoints for low-volume testing; no paid API key.
    // Not appropriate for unlimited production use; replace with a contracted provider.
    const nearest=selected||(await findPlaces(destination,lat,lng,3))[0];
    if(!nearest)return Response.json({error:'Destination not found. Add city and locality.'},{status:422});
    const {lng:toLng,lat:toLat}=nearest;
    const value=await roadRoute(lat,lng,nearest);
    if(!value)return Response.json({error:'Road route not found. Check destination.'},{status:422});
    if(value.distanceKm>100)return Response.json({error:'Route exceeds 100 km ride limit.'},{status:422});
    if(cache.size>300)cache.clear();cache.set(key,{time:now,value});
    return Response.json(value,{headers:{'Cache-Control':'no-store'}});
  }catch(e){return Response.json({error:'Automatic road distance unavailable. Please try again.'},{status:503});}
}
