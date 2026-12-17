export const getJson=async(url)=>{
  const response=await fetch(url,{headers:{'Accept':'application/json','User-Agent':'MoveRoutePilot/1.0 (road-distance calculator)'},signal:AbortSignal.timeout(9500),cache:'no-store'});
  if(!response.ok)throw new Error('Route provider unavailable');
  return response.json();
};

export async function roadRoute(lat,lng,destination){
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
