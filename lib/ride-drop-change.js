import {nightFare} from '../public/lib/ride-night-fare.js';
import {rideFare} from './ride-policy.js';
import {randomUUID} from 'node:crypto';
import {roadRoute} from './ride-road-quote.js';
import {inJaipur} from '../public/lib/jaipur-zone.js';
import {prepaidRide,totalRidePaise} from '../public/lib/ride-trip-fare.js';

export async function quoteChangedDrop(db,ride,body){
  const label=typeof body.drop==='string'?body.drop.trim().slice(0,240):'';
  const lat=body.dropLat,lng=body.dropLng;
  if(!label||typeof lat!=='number'||typeof lng!=='number'||!inJaipur(lat,lng))throw Error('Choose a new drop location in Jaipur.');
  const {rows:[captain]}=await db.query(`SELECT captain_lat AS lat,captain_lng AS lng FROM accounts
    WHERE id=$1 AND captain_location_at>now()-interval '30 seconds'`,[ride.captain_id]);
  if(!captain||!inJaipur(captain.lat,captain.lng))throw Error('Waiting for a fresh Captain location. Try again shortly.');
  const {rows:[settings]}=await db.query('SELECT * FROM ride_settings WHERE id=1');
  const newRoute=roadRoute(captain.lat,captain.lng,{lat,lng,label},ride.vehicle_type);
  const oldRoute=ride.drop_lat!=null&&ride.drop_lng!=null
    ?roadRoute(captain.lat,captain.lng,{lat:ride.drop_lat,lng:ride.drop_lng,label:ride.drop_address},ride.vehicle_type)
    :Promise.resolve(null);
  const [next,previous]=await Promise.all([newRoute,oldRoute]).catch(()=>[]);
  if(!next||!previous||next.distanceKm>100)throw Error('Could not verify the change in road distance. Please retry.');
  const differenceKm=next.distanceKm-previous.distanceKm;
  const floor=prepaidRide(ride)&&ride.payment_method==='razorpay'?Number(ride.fare):settings[ride.vehicle_type+'_minimum'];
  const distanceKm=Math.max(.1,Math.round((Number(ride.distance_km)+differenceKm)*10)/10);
  if(distanceKm>100)throw Error('The updated route exceeds the ride distance limit.');
  const pricing=nightFare(rideFare(settings,ride.vehicle_type,distanceKm),Number(ride.night_surcharge_paise)>0);
  const calculatedFare=pricing.fare;
  const revisedFare=Math.max(floor,calculatedFare);
  return {
    id:randomUUID(),expiresAt:Date.now()+120000,label,lat,lng,distanceKm,revisedFare,nightSurchargePaise:revisedFare===calculatedFare?pricing.surchargePaise:Number(ride.night_surcharge_paise||0),
    previousPaise:totalRidePaise(ride),totalPaise:Math.round(revisedFare*100)+Number(ride.wait_fee_paise),
    prepaidPaise:prepaidRide(ride)?Math.round(Number(ride.fare)*100):0,
    prepaidFloorApplied:prepaidRide(ride)&&ride.payment_method==='razorpay'&&calculatedFare<floor
  };
}
