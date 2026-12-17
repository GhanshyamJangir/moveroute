import {JAIPUR_BOUNDS,inJaipur} from '../../../public/lib/jaipur-zone.js';
import {parseDropPin} from '../../../public/lib/ride-drop-pin.js';
import {getDb} from '../../../lib/db.js';
import {loadUser,withinLimit} from '../../../lib/auth.js';
export const runtime='nodejs';
export const dynamic='force-dynamic';
const cache=new Map();
const placeCache=new Map();
const etaCache=new Map();
const liveEtaResponse=value=>Response.json(value,{headers:{'Cache-Control':'private, no-store'}});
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
  const label=[...new Set([p.name,p.street,p.locality,p.district,p.city||p.county,p.state,p.postcode].filter(Boolean))].join(', ').slice(0,240);
  return latitude!==null&&longitude!==null&&label?{label,lat:latitude,lng:longitude}:null;
}
async function findPlaces(query,lat,lng,limit,jaipur=false){
  const url=new URL('https://photon.komoot.io/api/');
  url.searchParams.set('q',query);
  url.searchParams.set('countrycode','IN');
  if(jaipur){
    const [[south,west],[north,east]]=JAIPUR_BOUNDS;
    url.searchParams.set('bbox',[west,south,east,north].join(','));
  }
  url.searchParams.set('limit',String(limit));
  if(lat!==null&&lng!==null){
    url.searchParams.set('lat',String(lat));
    url.searchParams.set('lon',String(lng));
  }
  const data=await getJson(url);
  const distinct=new Map();
  for(const place of (data.features||[]).map(placeFromFeature).filter(Boolean)){
    if(jaipur&&!inJaipur(place.lat,place.lng))continue;
    const key=JSON.stringify([place.label.toLowerCase(),place.lat.toFixed(3),place.lng.toFixed(3)]);
    if(!distinct.has(key))distinct.set(key,place);
  }
  return [...distinct.values()];
}
async function suggestPlaces(query,lat,lng){
  const places=await findPlaces(query,lat??26.9124,lng??75.7873,20,true);
  const words=value=>value.toLowerCase().match(/[\p{L}\p{N}]+/gu)||[];
  const queryWords=words(query);
  const matches=places.filter(place=>{
    const labelWords=words(place.label);
    return queryWords.length>0&&queryWords.every(word=>labelWords.some(part=>part.startsWith(word)));
  });
  if(matches.length)return matches.slice(0,8);
  const simplified=query.replace(/[^\p{L}\p{N}\s]/gu,' ').replace(/\s+/g,' ').trim();
  const firstPart=query.split(',')[0].trim();
  const fallback=firstPart!==query&&firstPart.length>=3?firstPart
    : simplified!==query&&simplified.length>=3?simplified
    : places.length===0&&query.split(' ').length>=3?query.split(' ').slice(0,-1).join(' '):'';
  if(!fallback)return places.slice(0,8);
  const wider=await findPlaces(fallback,lat??26.9124,lng??75.7873,20,true).catch(()=>[]);
  return [...new Map([...wider,...places].map(place=>[place.label,place])).values()]
    .sort((a,b)=>Number(b.label.toLowerCase().startsWith(firstPart.toLowerCase()))-Number(a.label.toLowerCase().startsWith(firstPart.toLowerCase()))).slice(0,8);
}
async function roadRoute(lat,lng,destination){
  const result=await getJson(`https://router.project-osrm.org/route/v1/driving/${lng},${lat};${destination.lng},${destination.lat}?overview=simplified&geometries=geojson&alternatives=false&steps=false`);
  const match=result.routes?.[0];
  if(!match||!Number.isFinite(match.distance)||match.distance<=0||!Number.isFinite(match.duration)||match.duration<0)return null;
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
  const pin=parseDropPin(ride.drop_address);
  const destination=dropLat!==null&&dropLng!==null
    ? {lat:dropLat,lng:dropLng,label:ride.drop_address}
    : pin?{...pin,label:ride.drop_address}:(await findPlaces(ride.drop_address,lat,lng,1))[0];
  const value=destination&&await roadRoute(lat,lng,destination);
  if(!value)return Response.json({error:'Road route unavailable.'},{status:422});
  if(cache.size>=300)cache.delete(cache.keys().next().value);
  cache.set(key,{time:Date.now(),value});
  return Response.json(value,{headers:{'Cache-Control':'private, no-store'}});
}
function recentCaptainPoint(ride,now){
  const observedAt=ride.captain_location_at?new Date(ride.captain_location_at).getTime():NaN;
  const lat=number(ride.captain_lat,-90,90),lng=number(ride.captain_lng,-180,180);
  if(!Number.isFinite(observedAt)||observedAt>now+5000||now-observedAt>120_000||lat===null||lng===null)return null;
  return {lat,lng};
}

async function captainPickupDistance(db,user,rideId,request){
  if(user?.role!=='picker')return Response.json({error:'Captain login required.'},{status:401});
  const {rows:[ride]}=await db.query(`SELECT r.pickup_lat,r.pickup_lng,a.captain_lat,a.captain_lng,a.captain_location_at
    FROM rides r JOIN accounts a ON a.id=r.captain_id
    WHERE r.id=$1 AND r.captain_id=$2
      AND (r.status='accepted' OR (r.status='offered' AND r.offer_expires_at>now()))`,[rideId,user.id]);
  if(!ride)return Response.json({error:'Ride offer unavailable.'},{status:404});
  const now=Date.now(),origin=recentCaptainPoint(ride,now);
  if(!origin)return liveEtaResponse({distanceKm:null,reason:'location_pending'});
  const lat=number(ride.pickup_lat,-90,90),lng=number(ride.pickup_lng,-180,180);
  if(lat===null||lng===null)return liveEtaResponse({distanceKm:null,reason:'route_pending'});

  const key=JSON.stringify(['captain-pickup',rideId,user.id,lat,lng]);
  const cached=etaCache.get(key);
  if(cached&&now-cached.time<30_000)return liveEtaResponse(await cached.value);
  if(!await withinLimit(db,request,'captain-pickup-distance',35,user.id)){
    return liveEtaResponse({distanceKm:null,reason:'route_pending'});
  }
  const pending=etaCache.get(key);
  if(pending&&Date.now()-pending.time<30_000)return liveEtaResponse(await pending.value);
  const value=roadRoute(origin.lat,origin.lng,{lat,lng}).then(route=>route?{distanceKm:route.distanceKm,etaMinutes:route.etaMinutes}
    :{distanceKm:null,reason:'route_pending'}).catch(()=>({distanceKm:null,reason:'route_pending'}));
  if(etaCache.size>=300)etaCache.delete(etaCache.keys().next().value);
  etaCache.set(key,{time:now,value});
  return liveEtaResponse(await value);
}

async function customerEta(db,user,rideId,request){
  if(user?.role!=='customer')return Response.json({error:'Customer login required.'},{status:401});
  const {rows:[ride]}=await db.query(`SELECT r.status,r.captain_id,r.pickup_lat,r.pickup_lng,r.drop_lat,r.drop_lng,
    r.drop_address,a.captain_lat,a.captain_lng,a.captain_location_at
    FROM rides r LEFT JOIN accounts a ON a.id=r.captain_id
    WHERE r.id=$1 AND r.customer_id=$2`,[rideId,user.id]);
  if(!ride)return Response.json({error:'Ride not found.'},{status:404});
  const stage=ride.status;
  if(stage!=='accepted'&&stage!=='in_progress')return liveEtaResponse({stage,etaMinutes:null});
  const now=Date.now();
  const origin=recentCaptainPoint(ride,now);
  if(!origin)return liveEtaResponse({stage,etaMinutes:null,reason:'location_pending'});
  const pickup=stage==='accepted';
  const toLat=number(pickup?ride.pickup_lat:ride.drop_lat,-90,90);
  const toLng=number(pickup?ride.pickup_lng:ride.drop_lng,-180,180);
  const destination=toLat!==null&&toLng!==null?{lat:toLat,lng:toLng}:pickup?null:parseDropPin(ride.drop_address);
  if(!destination)return liveEtaResponse({stage,etaMinutes:null,reason:'destination_pending'});

  const key=JSON.stringify([rideId,stage,ride.captain_id,destination.lat,destination.lng]);
  const cached=etaCache.get(key);
  if(cached&&now-cached.time<45_000)return liveEtaResponse(await cached.value);
  if(!await withinLimit(db,request,'customer-road-eta',25,user.id)){
    return liveEtaResponse({stage,etaMinutes:null,reason:'route_pending'});
  }
  // Share an in-progress routing request when two tabs refresh the same trip.
  const pending=etaCache.get(key);
  if(pending&&Date.now()-pending.time<45_000)return liveEtaResponse(await pending.value);
  const estimate=async()=>{
    try{
      const route=await roadRoute(origin.lat,origin.lng,destination);
      return route?{stage,etaMinutes:route.etaMinutes,distanceKm:route.distanceKm,estimatedAt:new Date().toISOString()}
        :{stage,etaMinutes:null,reason:'route_pending'};
    }catch{return {stage,etaMinutes:null,reason:'route_pending'};}
  };
  if(etaCache.size>=300)etaCache.delete(etaCache.keys().next().value);
  const value=estimate();
  etaCache.set(key,{time:now,value});
  return liveEtaResponse(await value);
}

export async function GET(request){
  try{
    const db=getDb(),user=await loadUser(db,request);
    const params=new URL(request.url).searchParams;
    const etaRideId=params.get('etaRideId');
    if(etaRideId)return await customerEta(db,user,etaRideId,request);
    const rideId=params.get('rideId');
    if(rideId&&params.get('leg')==='pickup')return await captainPickupDistance(db,user,rideId,request);
    if(rideId)return await captainRoute(db,user,rideId,request);
    if(user?.role!=='customer')return Response.json({error:'Customer login required.'},{status:401});
    const query=(params.get('q')||'').trim().replace(/\s+/g,' ').slice(0,120);
    if(query.length<3)return Response.json({places:[]});
    const lat=number(params.get('lat'),-90,90),lng=number(params.get('lng'),-180,180);
    const key=JSON.stringify([query.toLowerCase(),lat?.toFixed(2),lng?.toFixed(2)]);
    const cached=placeCache.get(key);
    if(cached&&Date.now()-cached.time<300_000)return Response.json({places:cached.places});
    if(!await withinLimit(db,request,'ride-place-search',100,user.id))return Response.json({error:'Too many searches. Type the address or retry shortly.'},{status:429});
    const places=await suggestPlaces(query,lat,lng);
    if(placeCache.size>=200)placeCache.delete(placeCache.keys().next().value);
    if(places.length)placeCache.set(key,{time:Date.now(),places});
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
    if(lat===null||lng===null||destination.length<5)return Response.json({error:'Choose a pickup and destination address.'},{status:400});
    const selectedLat=number(body.destinationLat,-90,90),selectedLng=number(body.destinationLng,-180,180);
    if(!inJaipur(lat,lng)||!inJaipur(selectedLat,selectedLng))return Response.json({error:'Select both locations inside the Jaipur service area.'},{status:422});
    const selected={lat:selectedLat,lng:selectedLng,label:destination};
    const key=JSON.stringify([lat,lng,selected?.lat,selected?.lng,destination.toLowerCase()]);
    const now=Date.now();
    if(cache.has(key)&&now-cache.get(key).time<10*60*1000)return Response.json(cache.get(key).value);
    if(!await withinLimit(getDb(),request,'road-route',16,user.id))return Response.json({error:'Too many route requests. Try again shortly.'},{status:429});
    // Public best-effort routing endpoints for low-volume testing; no paid API key.
    // Not appropriate for unlimited production use; replace with a contracted provider.
    const value=await roadRoute(lat,lng,selected);
    if(!value)return Response.json({error:'Road route not found. Check destination.'},{status:422});
    if(value.distanceKm>100)return Response.json({error:'Route exceeds 100 km ride limit.'},{status:422});
    if(cache.size>300)cache.clear();cache.set(key,{time:now,value});
    return Response.json(value,{headers:{'Cache-Control':'no-store'}});
  }catch(e){return Response.json({error:'Automatic road distance unavailable. Please try again.'},{status:503});}
}
