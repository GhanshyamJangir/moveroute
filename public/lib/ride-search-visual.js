// The overlay is a visual representation of the real circular search boundary.
export function searchProgress(ride){
  const total=Math.max(0,Math.trunc(Number(ride?.search_requested)||0));
  const unanswered=Math.min(total,Math.max(0,Math.trunc(Number(ride?.search_unanswered)||0)));
  const radius=Math.max(500,Math.min(4000,Number(ride?.search_radius_m)||500));
  return {total,unanswered,radius,percent:total?unanswered/total*100:0};
}
export function searchGeometry(center,radius){
  const size=300,limit=Math.ceil(radius/size)+3;
  const latScale=111195,lngScale=latScale*Math.cos(center.lat*Math.PI/180);
  const point=([x,y])=>({lat:center.lat+y/latScale,lng:center.lng+x/lngScale});
  const outer=Array.from({length:64},(_,i)=>[radius*Math.cos(i*Math.PI/32),radius*Math.sin(i*Math.PI/32)]);
  const cross=(a,b,p)=>(b[0]-a[0])*(p[1]-a[1])-(b[1]-a[1])*(p[0]-a[0]);
  function clip(poly){
    for(let i=0;i<outer.length&&poly.length;i++){
      const a=outer[i],b=outer[(i+1)%outer.length],out=[];
      for(let j=0;j<poly.length;j++){
        const p=poly[j],q=poly[(j+1)%poly.length],dp=cross(a,b,p),dq=cross(a,b,q);
        if(dp>=0)out.push(p);
        if((dp>=0)!==(dq>=0)){
          const t=dp/(dp-dq);
          out.push([p[0]+(q[0]-p[0])*t,p[1]+(q[1]-p[1])*t]);
        }
      }
      poly=out;
    }
    return poly;
  }
  const cells=[];
  for(let r=-limit;r<=limit;r++)for(let q=-limit;q<=limit;q++){
    const x=Math.sqrt(3)*size*(q+r/2),y=1.5*size*r;
    if(Math.hypot(x,y)>radius+size)continue;
    const poly=clip(Array.from({length:6},(_,i)=>{
      const a=(30+i*60)*Math.PI/180;return [x+size*Math.cos(a),y+size*Math.sin(a)];
    }));
    if(poly.length>=3)cells.push(poly.map(point));
  }
  return {cells,bounds:[point([-radius,-radius]),point([radius,radius])]};
}
