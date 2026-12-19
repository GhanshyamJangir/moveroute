// Read-only local diagnostic. Does not display addresses, account IDs or secrets.
import {getDb} from '../lib/db.js';
import {rideBaseFare} from '../public/lib/ride-night-fare.js';
const db=getDb();
try{
  const {rows:[settings]}=await db.query('SELECT * FROM ride_settings WHERE id=1');
  if(!settings)throw Error('Ride pricing settings missing.');
  console.log('CURRENT ADMIN PRICING (INR)');
  console.table(['bike','auto','cab'].map(vehicle=>({
    vehicle,base:settings[vehicle+'_base'],minimum:settings[vehicle+'_minimum'],
    included_km:settings.included_km,extra_started_km:settings[vehicle+'_per_km']
  })));
  const {rows}=await db.query(`SELECT to_char(created_at AT TIME ZONE 'Asia/Kolkata','DD-MM-YYYY HH24:MI:SS') AS booked_ist,
    vehicle_type,status,distance_km,fare,revised_fare,night_surcharge_paise,wait_fee_paise
    FROM rides ORDER BY created_at DESC LIMIT 12`);
  console.log('LATEST RIDES (NO PERSONAL DETAILS)');
  console.table(rows.map(row=>({
    booked_ist:row.booked_ist,vehicle:row.vehicle_type,status:row.status,
    distance_km:Number(row.distance_km),booked_fare:Number(row.fare),
    revised_fare:row.revised_fare==null?'-':Number(row.revised_fare),
    slot_extra:Number(row.night_surcharge_paise||0)/100,
    waiting_charge:Number(row.wait_fee_paise||0)/100,
    current_day_formula:rideBaseFare(settings,row.vehicle_type,Number(row.distance_km))
  })));
  console.log('Current day formula uses current settings; historical settings could differ. Compare stored distances and booked fares.');
}finally{await db.end();}
