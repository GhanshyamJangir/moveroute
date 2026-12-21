export const freePickupSeconds=180;
export const pickupWaitRatePaise=type=>type==='bike'?150:300;
export function pickupWaitPaise(type,arrivedAt,now=Date.now(),freeMinutes,rate){
  const arrived=Date.parse(arrivedAt);
  if(!Number.isFinite(arrived))return 0;
  const paidMinutes=Math.floor(Math.max(0,now-arrived-(freeMinutes??3)*60000)/60000);
  return (rate??pickupWaitRatePaise(type))*paidMinutes;
}

// The same server-arrival timestamp drives both participant countdowns.
export function pickupWaitClock(arrivedAt,now=Date.now(),freeMinutes){
  const freePickupSeconds=(freeMinutes??3)*60;
  const arrived=Date.parse(arrivedAt);
  if(!Number.isFinite(arrived)||!Number.isFinite(now))return {text:'—',overtime:false};
  const elapsed=Math.max(0,Math.floor((now-arrived)/1000));
  const overtime=elapsed>=freePickupSeconds;
  const seconds=Math.abs(freePickupSeconds-elapsed);
  return {text:(overtime?'+':'')+Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0'),overtime};
}

export function prepaidRide(ride){
  return ['razorpay','wallet'].includes(ride.payment_method)&&ride.payment_status==='collected';
}
export function totalRidePaise(ride){
  return Math.round(Number(ride.revised_fare??ride.fare)*100)+Number(ride.wait_fee_paise||0);
}
export function rideAdjustmentDuePaise(ride){
  return prepaidRide(ride)&&!ride.adjustment_paid_at?Math.max(0,totalRidePaise(ride)-Math.round(Number(ride.fare)*100)):0;
}
export function rideCollectionPaise(ride){
  return prepaidRide(ride)?rideAdjustmentDuePaise(ride):totalRidePaise(ride);
}
export function captainTripEarningsPaise(ride){
  return Math.max(0,totalRidePaise(ride)-Math.round(Number(ride.commission)*100));
}
export function rideFullyPaid(ride){
  return ride.payment_status==='collected'&&!rideAdjustmentDuePaise(ride);
}
