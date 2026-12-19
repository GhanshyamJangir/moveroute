const customerLocked=new Set(['searching','offered','accepted','arrived','in_progress']);

export function rideNavigationFocus(role,rides,now=Date.now()){
  if(role==='customer')return rides.find(ride=>customerLocked.has(ride.status))||null;
  if(role==='picker')return rides.find(ride=>['accepted','arrived','in_progress'].includes(ride.status)||(ride.status==='offered'&&Date.parse(ride.offer_expires_at)>now))||null;
  return null;
}
