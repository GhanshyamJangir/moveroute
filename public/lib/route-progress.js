// Keep the part of the road route ahead of the GPS marker.
export function remainingRoad(path,point,minimum=0){
  if(!point||path.length<2)return {path,progress:minimum};
  const lngScale=Math.cos(point.lat*Math.PI/180);
  let nearest=null;
  for(let i=Math.floor(minimum);i<path.length-1;i++){
    const a=path[i],b=path[i+1];
    const ax=(a.lng-point.lng)*lngScale,ay=a.lat-point.lat;
    const dx=(b.lng-a.lng)*lngScale,dy=b.lat-a.lat;
    const length=dx*dx+dy*dy;
    const t=length?Math.max(0,minimum-i,Math.min(1,-(ax*dx+ay*dy)/length)):0;
    const distance=(ax+t*dx)**2+(ay+t*dy)**2;
    if(!nearest||distance<nearest.distance)nearest={i,t,distance};
  }
  if(!nearest)return {path:path.slice(-1),progress:minimum};
  if(nearest.distance>(60/111_195)**2){
    const i=Math.min(path.length-2,Math.floor(minimum)),t=minimum-i;
    const a=path[i],b=path[i+1];
    return {path:[{lat:a.lat+(b.lat-a.lat)*t,lng:a.lng+(b.lng-a.lng)*t},...path.slice(i+1)],progress:minimum};
  }
  const {i,t}=nearest,a=path[i],b=path[i+1];
  return {path:[{lat:a.lat+(b.lat-a.lat)*t,lng:a.lng+(b.lng-a.lng)*t},...path.slice(i+1)],progress:i+t};
}
