import {approximateKm} from './ride-policy.js';

export const SEARCH_STEP_M=500;
export const SEARCH_MAX_M=4000;

// Each ride starts with every eligible Captain in the first non-empty radius.
// Thereafter the initial group size is the maximum simultaneous offer count.
export function planRideOffers(ride,captains,busyIds,attempts){
  const previousRadius=Math.max(0,Math.min(SEARCH_MAX_M,Number(ride.search_radius_m)||0));
  const slots=Math.max(0,Number(ride.search_slots)||0);
  const pending=attempts.filter(o=>o.decision==='offered').length;
  const remaining=slots?Math.max(0,slots-pending):Infinity;
  const tried=new Set(attempts.map(o=>o.captain_id));
  let radius=previousRadius||SEARCH_STEP_M;
  if(remaining===0)return {radius,slots,chosen:[]};
  const pool=captains.filter(c=>!busyIds.has(c.id)&&!tried.has(c.id)
    &&(ride.vehicle_type==='auto'?['auto','tuktuk'].includes(c.vehicle_type):c.vehicle_type===ride.vehicle_type))
    .map(c=>({...c,distanceM:1000*approximateKm(Number(ride.pickup_lat),Number(ride.pickup_lng),Number(c.captain_lat),Number(c.captain_lng))}))
    .filter(c=>Number.isFinite(c.distanceM)&&c.distanceM<=SEARCH_MAX_M)
    .sort((a,b)=>a.distanceM-b.distanceM||String(a.id).localeCompare(String(b.id)));
  let chosen=pool.filter(c=>c.distanceM<=radius);
  // Expand only one 500 m band per search pass, and only to fill unused slots.
  // If the first group is not yet formed, expand only when the current band is empty.
  const needsExpansion=slots?chosen.length<remaining:chosen.length===0;
  if(previousRadius&&needsExpansion&&radius<SEARCH_MAX_M){
    radius+=SEARCH_STEP_M;
    chosen=pool.filter(c=>c.distanceM<=radius);
  }
  chosen=chosen.slice(0,remaining);
  return {radius,slots:slots||chosen.length,chosen};
}
