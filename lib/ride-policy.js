// Pure policy rules shared by the ride API and test runner. Amounts are integer INR.
export const rideVehicles=['bike','auto','cab'];
export const rideContactStatuses=Object.freeze(['accepted','arrived']);
export function rideFare(settings,type,distance){
  if(!rideVehicles.includes(type)||!Number.isFinite(distance)||distance<=0||distance>100)throw new Error('Invalid ride type or distance.');
  const base=Number(settings[`${type}_base`]);
  const perKm=Number(settings[`${type}_per_km`]);
  const minFare=Number(settings[`${type}_minimum`]);
  const included=Number(settings.included_km);
  if(![base,perKm,minFare,included].every(Number.isFinite))throw new Error('Ride pricing configuration is incomplete.');
  return Math.max(minFare,base+Math.max(0,Math.ceil(distance-included))*perKm);
}
export function rideCancellationFee(settings,ride,nowMs=Date.now()){
  if(!['scheduled','searching','offered','accepted','arrived'].includes(ride.status))return null;
  if(['scheduled','searching','offered'].includes(ride.status))return 0;
  const acceptedAt=ride.accepted_at?new Date(ride.accepted_at).getTime():0;
  const graceSec=Number(settings.cancel_free_grace_seconds);
  if(acceptedAt&&nowMs-acceptedAt<=graceSec*1000)return 0;
  const percentage=Math.min(10,Math.max(0,Number(settings.cancel_percent)));
  const cap=Math.min(100,Math.max(0,Number(settings.cancel_fee_cap)));
  return Math.min(Number(ride.fare),cap,Math.round(Number(ride.fare)*percentage/100));
}
export function canBookTestRide(phone){
  if(process.env.RIDE_BOOKING_ENABLED!=='true')return false;
  const allowlist=(process.env.RIDE_TEST_PHONE_ALLOWLIST||'').split(',').map(v=>v.trim()).filter(Boolean);
  if(allowlist.length)return allowlist.includes(String(phone||''));
  return true;
}

export function approximateKm(a,b,c,d){
  const r=Math.PI/180,dl=(d-b)*r,dp=(c-a)*r;
  const x=Math.sin(dp/2)**2+Math.cos(a*r)*Math.cos(c*r)*Math.sin(dl/2)**2;
  return 12742*Math.asin(Math.min(1,Math.sqrt(x)));
}
export function chooseNearbyCaptain(ride,captains,busyIds,attemptedIds,maxSearchKm){
  return captains.filter(c=>!busyIds.has(c.id)&&!attemptedIds.has(`${ride.id}:${c.id}`)
    &&(ride.vehicle_type==='auto'?['auto','tuktuk'].includes(c.vehicle_type):c.vehicle_type===ride.vehicle_type))
    .map(c=>({...c,distance:approximateKm(Number(ride.pickup_lat),Number(ride.pickup_lng),Number(c.captain_lat),Number(c.captain_lng))}))
    .filter(c=>Number.isFinite(c.distance)&&c.distance<=maxSearchKm)
    .sort((a,b)=>a.distance-b.distance)[0]||null;
}
