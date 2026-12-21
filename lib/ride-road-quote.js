import {routingOrigin} from "./bike-routing.js";
export const getJson=async(url)=>{
  const response=await fetch(url,{headers:{'Accept':'application/json','User-Agent':'MoveRoutePilot/1.0 (road-distance calculator)'},signal:AbortSignal.timeout(9500),cache:'no-store'});
  if(!response.ok)throw new Error('Route provider unavailable');
  return response.json();
};

export async function roadRoute(lat,lng,destination,vehicle='bike'){
  if(process.env.GOOGLE_ROUTES_API_KEY){
    const stop=(latitude,longitude)=>({location:{latLng:{latitude,longitude}}});
    const res=await fetch('https://routes.googleapis.com/directions/v2:computeRoutes',{
      method:'POST',redirect:'error',signal:AbortSignal.timeout(9500),cache:'no-store',
      headers:{'Content-Type':'application/json','X-Goog-Api-Key':process.env.GOOGLE_ROUTES_API_KEY,
        'X-Goog-FieldMask':'routes.distanceMeters,routes.duration,routes.polyline.geoJsonLinestring'},
      body:JSON.stringify({origin:stop(lat,lng),destination:stop(destination.lat,destination.lng),travelMode:vehicle==='auto'?'DRIVE':'TWO_WHEELER',polylineEncoding:'GEO_JSON_LINESTRING'})
    });
    if(!res.ok)return null;
    const route=(await res.json()).routes?.[0];
    const seconds=Number(route?.duration?.replace(/s$/,''));
    if(!route?.distanceMeters||!Number.isFinite(seconds))return null;
    return {distanceKm:Math.max(.1,Math.ceil(route.distanceMeters/100)/10),etaMinutes:Math.max(1,Math.ceil(seconds/60)),
      destinationMatch:destination.label,routeCoordinates:(route.polyline?.geoJsonLinestring?.coordinates||[]).map(([x,y])=>[y,x]),provider:'google'};
  }
  const result=await getJson(`${routingOrigin()}/route/v1/driving/${lng},${lat};${destination.lng},${destination.lat}?overview=simplified&geometries=geojson&alternatives=false&steps=false`);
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
