import {randomUUID} from 'node:crypto';
import {approximateKm} from './ride-policy.js';
import {notify} from './app-experience-api.js';
import {dispatchLock} from './captain-operations.js';

const eligible=`a.role='picker' AND a.status='active' AND (a.suspended_until IS NULL OR a.suspended_until<=now())
  AND a.captain_online AND captain_dues_allowed(a.captain_dues_blocked_at,a.captain_dues_due_at) AND a.captain_online_at>now()-interval '90 seconds'
  AND a.captain_live_check_at>now()-interval '24 hours'
  AND a.aadhaar_front IS NOT NULL AND a.aadhaar_back IS NOT NULL AND a.vehicle_rc IS NOT NULL
  AND a.driving_license IS NOT NULL AND a.live_photo IS NOT NULL AND NOT EXISTS(
    SELECT 1 FROM rides r WHERE r.captain_id=a.id AND r.status IN ('offered','accepted','arrived','in_progress')
  ) AND NOT EXISTS(SELECT 1 FROM ride_offers o JOIN rides r ON r.id=o.ride_id
    WHERE o.captain_id=a.id AND o.decision='offered' AND o.expires_at>now() AND r.archived_at IS NULL
    AND r.status IN ('searching','offered'))`;

async function underDispatchLock(db,run){
  const client=await db.connect();
  try{
    await client.query('BEGIN');
    await client.query('SELECT pg_advisory_xact_lock($1)',[dispatchLock]);
    const result=await run(client);
    await client.query('COMMIT');
    return result;
  }catch(error){await client.query('ROLLBACK');throw error;}
  finally{client.release();}
}

export async function assignParcelManually(db,parcel,captainId){
  return underDispatchLock(db,client=>client.query(`UPDATE parcels p SET captain_id=a.id,status='assigned',
    offer_expires_at=NULL,updated_at=now()
    FROM accounts a WHERE p.id=$1 AND p.status=$2 AND p.captain_id IS NOT DISTINCT FROM $3
      AND a.id::text=$4 AND a.vehicle_type=p.vehicle_type AND ${eligible}
      AND NOT EXISTS(SELECT 1 FROM parcels busy WHERE busy.captain_id=a.id AND busy.id<>p.id
        AND busy.status IN ('assigned','accepted','picked_up','in_transit'))
    RETURNING p.id`,[parcel.id,parcel.status,parcel.captain_id,captainId]));
}

export function nearestParcelCaptain(parcel,captains,maxKm){
  return captains.filter(c=>c.vehicle_type===parcel.vehicle_type&&!c.busy)
    .map(c=>({captain:c,distance:approximateKm(Number(parcel.pickup_lat),Number(parcel.pickup_lng),Number(c.captain_lat),Number(c.captain_lng))}))
    .filter(c=>c.distance<=maxKm)
    .sort((a,b)=>a.distance-b.distance||a.captain.id.localeCompare(b.captain.id))[0]?.captain;
}

export async function dispatchParcels(db){
  const assigned=await underDispatchLock(db,async client=>{
    await client.query(`UPDATE parcels SET status='requested',captain_id=NULL,offer_expires_at=NULL,updated_at=now()
      WHERE status='assigned' AND offer_expires_at<=now()`);
    const {rows:pending}=await client.query(`SELECT id,customer_id,vehicle_type,pickup_lat,pickup_lng
      FROM parcels WHERE status='requested' AND pickup_lat IS NOT NULL AND pickup_lng IS NOT NULL
      ORDER BY created_at FOR UPDATE SKIP LOCKED`);
    if(!pending.length)return [];
    const {rows:captains}=await client.query(`SELECT a.id,a.vehicle_type,a.captain_lat,a.captain_lng FROM accounts a WHERE ${eligible}
      AND a.captain_location_at>now()-interval '5 minutes' AND a.captain_lat IS NOT NULL AND a.captain_lng IS NOT NULL
      AND NOT EXISTS(SELECT 1 FROM parcels p WHERE p.captain_id=a.id AND p.status IN ('assigned','accepted','picked_up','in_transit'))`);
    if(!captains.length)return [];
    const {rows:[policy]}=await client.query('SELECT max_search_km,offer_seconds FROM ride_settings WHERE id=1');
    const {rows:attempts}=await client.query('SELECT parcel_id,captain_id FROM parcel_offers WHERE parcel_id=ANY($1::text[])',[pending.map(p=>p.id)]);
    const tried=new Set(attempts.map(a=>a.parcel_id+':'+a.captain_id)),offers=[];
    for(const parcel of pending){
      const captain=nearestParcelCaptain(parcel,captains.filter(c=>!tried.has(parcel.id+':'+c.id)),Number(policy?.max_search_km??10));
      if(!captain)continue;
      await client.query(`UPDATE parcels SET status='assigned',captain_id=$2,offer_expires_at=now()+($3::integer*interval '1 second'),updated_at=now()
        WHERE id=$1`,[parcel.id,captain.id,Number(policy?.offer_seconds??40)]);
      await client.query('INSERT INTO parcel_offers(parcel_id,captain_id) VALUES($1,$2) ON CONFLICT DO NOTHING',[parcel.id,captain.id]);
      await client.query('INSERT INTO parcel_events(id,parcel_id,status,detail) VALUES($1,$2,$3,$4)',[randomUUID(),parcel.id,'assigned','Offered to nearby Captain']);
      offers.push({...parcel,captainId:captain.id});
      captain.busy=true;
    }
    return offers;
  });
  await Promise.allSettled(assigned.flatMap(p=>[
    notify(db,[p.captainId],'parcel',p.id,'assigned','New parcel request','Tap Accept or Decline.'),
    notify(db,[p.customer_id],'parcel',p.id,'assigned','Parcel offer sent','Waiting for Captain response.')
  ]));
  return assigned;
}
