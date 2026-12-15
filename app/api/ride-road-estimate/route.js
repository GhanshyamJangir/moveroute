import {getDb} from '../../../lib/db.js';
import {loadUser,withinLimit} from '../../../lib/auth.js';
export const runtime='nodejs';
export const dynamic='force-dynamic';
const cache=new Map();
const number=(value,min,max)=>{const n=Number(value);return Number.isFinite(n)&&n>=min&&n<=max?n:null;};
const getJson=async(url)=>{
  const response=await fetch(url,{headers:{'Accept':'application/json','User-Agent':'MoveRoutePilot/1.0 (road-distance calculator)'},signal:AbortSignal.timeout(9500),cache:'no-store'});
  if(!response.ok)throw new Error('Route provider unavailable');
  return response.json();
};
export async function POST(request){
  try{
    const user=await loadUser(getDb(),request);
    if(!user||user.role!=='customer')return Response.json({error:'Customer login required.'},{status:401});
    const body=await request.json();
    const lat=number(body.pickupLat,-90,90),lng=number(body.pickupLng,-180,180);
    const destination=String(body.destination||'').trim().slice(0,160);
    if(lat===null||lng===null||destination.length<5)return Response.json({error:'Allow pickup GPS and enter a destination.'},{status:400});
    const key=`${lat.toFixed(3)}:${lng.toFixed(3)}:${destination.toLowerCase()}`;
    const now=Date.now();
    if(cache.has(key)&&now-cache.get(key).time<10*60*1000)return Response.json(cache.get(key).value);
    if(!await withinLimit(getDb(),request,'road-route',16,user.id))return Response.json({error:'Too many route requests. Try again shortly.'},{status:429});
    // Public best-effort routing endpoints for low-volume testing; no paid API key.
    // Not appropriate for unlimited production use; replace with a contracted provider.
    const search=new URL('https://photon.komoot.io/api/');
    search.searchParams.set('q',destination+', India');search.searchParams.set('limit','3');
    search.searchParams.set('lat',String(lat));search.searchParams.set('lon',String(lng));
    const places=await getJson(search);
    const nearby=(places.features||[]).filter(x=>x.geometry?.type==='Point'&&Array.isArray(x.geometry.coordinates));
    if(!nearby.length)return Response.json({error:'Destination not found. Add city and locality.'},{status:422});
    const nearest=nearby[0];const [toLng,toLat]=nearest.geometry.coordinates;
    if(number(toLat,-90,90)===null||number(toLng,-180,180)===null)throw new Error('Invalid coordinates');
    const route=await getJson(`https://router.project-osrm.org/route/v1/driving/${lng},${lat};${toLng},${toLat}?overview=simplified&geometries=geojson&alternatives=false&steps=false`);
    const match=route.routes?.[0];
    if(!match||!Number.isFinite(match.distance)||match.distance<=0)return Response.json({error:'Road route not found. Check destination.'},{status:422});
    const km=Math.ceil(match.distance/100)/10;
    if(km>100)return Response.json({error:'Route exceeds 100 km ride limit.'},{status:422});
    const p=nearest.properties||{};
    const place=[p.name,p.street,p.city||p.county,p.state].filter(Boolean).join(', ');
    const value={distanceKm:Math.max(.1,km),etaMinutes:Math.max(1,Math.ceil(match.duration/60)),destinationMatch:place||destination,routeCoordinates:(match.geometry?.coordinates||[]).filter((_,index)=>index%Math.max(1,Math.ceil((match.geometry?.coordinates?.length||1)/450))===0).map(point=>[point[1],point[0]]),provider:'pilot-road-routing'};
    if(cache.size>300)cache.clear();cache.set(key,{time:now,value});
    return Response.json(value,{headers:{'Cache-Control':'no-store'}});
  }catch(e){return Response.json({error:'Automatic road distance unavailable. Please try again.'},{status:503});}
}
