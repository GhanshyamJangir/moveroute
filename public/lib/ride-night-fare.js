// Shared browser/server pricing. India has a fixed UTC+05:30 offset.
// All arithmetic in paise; split an odd paisa with the remainder to Captain.
export function isNightRide(time=Date.now()){
  const ms=new Date(time).getTime();
  if(!Number.isFinite(ms))return false;
  const hour=new Date(ms+330*60000).getUTCHours();
  return hour>=22||hour<6;
}
export function nightFare(baseFare,night){
  const basePaise=Math.round(Number(baseFare)*100);
  const surchargePaise=night?Math.round(basePaise*35/100):0;
  const platformPaise=Math.floor(surchargePaise/2);
  return {fare:(basePaise+surchargePaise)/100,surchargePaise,platformPaise,captainPaise:surchargePaise-platformPaise};
}
export function rideBaseFare(settings,type,distance){
  if(!['bike','auto','cab'].includes(type)||!Number.isFinite(distance)||distance<=0||distance>100)throw Error('Invalid ride type or distance.');
  const base=Number(settings[type+'_base']),perKm=Number(settings[type+'_per_km']),minFare=Number(settings[type+'_minimum']),included=Number(settings.included_km);
  if(![base,perKm,minFare,included].every(Number.isFinite))throw Error('Ride pricing configuration is incomplete.');
  return Math.max(minFare,base+Math.max(0,Math.ceil(distance-included))*perKm);
}
export function rideNightQuote(settings,type,distance,time=Date.now()){
  const base=rideBaseFare(settings,type,distance);
  return {...nightFare(base,isNightRide(time)),base};
}
export const nightPlatformPaise=ride=>Math.floor(Math.max(0,Number(ride.night_surcharge_paise)||0)/2);
