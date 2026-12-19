export const demandLimitM=3000;
const valid=(lat,lng)=>Number.isFinite(lat)&&Number.isFinite(lng)&&Math.abs(lat)<=90&&Math.abs(lng)<=180;
export function metersBetween(a,b){
  const rad=Math.PI/180,dLat=(a.lat-b.lat)*rad,dLng=(a.lng-b.lng)*rad;
  const x=Math.sin(dLat/2)**2+Math.cos(a.lat*rad)*Math.cos(b.lat*rad)*Math.sin(dLng/2)**2;
  return 12742000*Math.asin(Math.min(1,Math.sqrt(x)));
}
// Retain aggregated zones only, clipping each circle fully inside the range.
export function localDemandZones(zones,center){
  if(!center||!valid(center.lat,center.lng))return [];
  return zones.flatMap(z=>{
    const lat=Number(z.lat),lng=Number(z.lng),rides=Number(z.rides);
    if(!valid(lat,lng)||!Number.isFinite(rides)||rides<3)return [];
    const distance=metersBetween({lat,lng},center);
    const radiusM=Math.min(850,Number(z.radiusM)||850,Math.floor(demandLimitM-distance));
    return radiusM>=100?[{lat,lng,rides,radiusM}]:[];
  }).sort((a,b)=>b.rides-a.rides).slice(0,30);
}
