const limits={bike:10,auto:30};
export function parcelWeightLimit(vehicle){
  return Object.hasOwn(limits,vehicle)?limits[vehicle]:null;
}
