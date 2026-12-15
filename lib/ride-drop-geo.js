/** Server-side validation of Captain GPS relative to customer-selected destination pin. */
export const DROP_MAX_DISTANCE_METRES=250;
export const DROP_MAX_ACCURACY_METRES=150;
export const DROP_MAX_GPS_AGE_MS=30000;
const toRad=value=>value*Math.PI/180;
export function metresBetween(lat1,lng1,lat2,lng2){
  const latA=toRad(lat1),latB=toRad(lat2),dLat=toRad(lat2-lat1),dLng=toRad(lng2-lng1);
  const h=Math.sin(dLat/2)**2+Math.cos(latA)*Math.cos(latB)*Math.sin(dLng/2)**2;
  return 6371000*2*Math.atan2(Math.sqrt(h),Math.sqrt(Math.max(0,1-h)));
}
const valid=(value,min,max)=>typeof value==='number'&&Number.isFinite(value)&&value>=min&&value<=max;
export function validateDropLocation({dropLat,dropLng,lat,lng,accuracy,capturedAt},now=Date.now()){
  if(!valid(dropLat,-90,90)||!valid(dropLng,-180,180))return {ok:false,error:'Customer has not confirmed arrival at the destination yet. Ask the Customer to tap Confirm drop location.'};
  if(!valid(lat,-90,90)||!valid(lng,-180,180))return {ok:false,error:'Current GPS coordinates unavailable. Enable location and retry.'};
  if(!valid(accuracy,0,10000)||accuracy>DROP_MAX_ACCURACY_METRES)return {ok:false,error:`GPS accuracy is too low (${Number.isFinite(accuracy)?Math.round(accuracy):'unknown'} m). Move to an open area and try again.`};
  if(!valid(capturedAt,0,Number.MAX_SAFE_INTEGER)||capturedAt>now+5000||now-capturedAt>DROP_MAX_GPS_AGE_MS)return {ok:false,error:'GPS location is outdated. Tap Complete ride to get a fresh fix.'};
  const distance=metresBetween(dropLat,dropLng,lat,lng);
  if(distance>DROP_MAX_DISTANCE_METRES)return {ok:false,error:`You are about ${Math.round(distance)} m from the Customer's confirmed drop location. Reach the drop before completing the ride.`,distance};
  return {ok:true,distance};
}
