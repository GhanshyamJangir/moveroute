export const freePickupSeconds=180;
export const pickupWaitRatePaise=type=>type==='bike'?150:300;
export function pickupWaitPaise(type,arrivedAt,now=Date.now()){
  const arrived=Date.parse(arrivedAt);
  if(!Number.isFinite(arrived))return 0;
  const paidMinutes=Math.floor(Math.max(0,now-arrived-freePickupSeconds*1000)/60000);
  return pickupWaitRatePaise(type)*paidMinutes;
}

export function prepaidRide(ride){
  return ['razorpay','wallet'].includes(ride.payment_method)&&ride.payment_status==='collected';
}
export function totalRidePaise(ride){
  return Number(ride.revised_fare??ride.fare)*100+Number(ride.wait_fee_paise||0);
}
export function rideAdjustmentDuePaise(ride){
  return prepaidRide(ride)&&!ride.adjustment_paid_at?Math.max(0,totalRidePaise(ride)-Number(ride.fare)*100):0;
}
export function rideCollectionPaise(ride){
  return prepaidRide(ride)?rideAdjustmentDuePaise(ride):totalRidePaise(ride);
}
export function captainTripEarningsPaise(ride){
  return Math.max(0,totalRidePaise(ride)-Number(ride.commission)*100);
}
export function rideFullyPaid(ride){
  return ride.payment_status==='collected'&&!rideAdjustmentDuePaise(ride);
}
