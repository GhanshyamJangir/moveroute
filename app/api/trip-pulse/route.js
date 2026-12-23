import {getDb} from '../../../lib/db.js';
import {loadUser,withinLimit} from '../../../lib/auth.js';
import {liveTripPosition} from '../../../lib/captain-operations.js';
import {inJaipur} from '../../../public/lib/jaipur-zone.js';
export const runtime='nodejs';
export const dynamic='force-dynamic';
export const maxDuration=30;
const headers={'Cache-Control':'private, no-store'};
const reply=(data,status=200)=>Response.json(data,{status,headers});
async function nearby(db,p){
  const lat=p.get('lat'),lng=p.get('lng');
  if(!inJaipur(lat,lng))return reply({error:'Choose a Jaipur pickup.'},400);
  // Only aggregated availability leaves the server, never unassigned GPS coordinates.
  const {rows}=await db.query(`WITH pool AS (
    SELECT CASE WHEN vehicle_type='tuktuk' THEN 'auto' ELSE vehicle_type END kind,
      111.195*sqrt(power(captain_lat::float8-$1::float8,2)+power((captain_lng::float8-$2::float8)*0.892,2)) km
    FROM accounts a WHERE role='picker' AND status='active' AND captain_online
    AND captain_online_at>now()-interval '90 seconds' AND captain_location_at>now()-interval '60 seconds'
    AND captain_live_check_at>now()-interval '24 hours' AND (suspended_until IS NULL OR suspended_until<=now())
    AND captain_dues_allowed(captain_dues_blocked_at,captain_dues_due_at)
    AND a.aadhaar_front IS NOT NULL AND a.aadhaar_back IS NOT NULL AND a.vehicle_rc IS NOT NULL AND a.driving_license IS NOT NULL AND a.live_photo IS NOT NULL
    AND NOT EXISTS (SELECT 1 FROM rides r WHERE r.captain_id=a.id AND status IN ('offered','accepted','arrived','in_progress'))
    AND NOT EXISTS (SELECT 1 FROM ride_offers o JOIN rides r ON r.id=o.ride_id
      WHERE o.captain_id=a.id AND o.decision='offered' AND o.expires_at>now() AND r.archived_at IS NULL
      AND r.status IN ('searching','offered'))
    AND NOT EXISTS (SELECT 1 FROM parcels t WHERE t.captain_id=a.id AND status IN ('assigned','accepted','picked_up','in_transit'))
  ) SELECT kind,count(*)::int count,greatest(2,ceil(min(km)*4))::int minutes FROM pool
    WHERE km<=5 AND kind IN ('bike','auto','cab') GROUP BY kind`,[Number(lat),Number(lng)]);
  return reply({vehicles:rows});
}
async function board(db){
  const {rows:fleet}=await db.query(`SELECT a.name,a.vehicle_no,a.vehicle_type,
    CASE WHEN captain_location_at>now()-interval '90 seconds' THEN captain_lat END lat,
    CASE WHEN captain_location_at>now()-interval '90 seconds' THEN captain_lng END lng,
    (SELECT id FROM rides WHERE captain_id=a.id AND status IN ('accepted','arrived','in_progress') LIMIT 1) trip
    FROM accounts a WHERE role='picker' AND status='active' AND captain_online AND captain_online_at>now()-interval '90 seconds'`);
  const {rows:active}=await db.query(`SELECT id,status,vehicle_type,pickup_address,drop_address,
    greatest(0,extract(epoch FROM now()-coalesce(scheduled_at,created_at))::int) seconds
    FROM rides WHERE status IN ('searching','offered','accepted','arrived','in_progress') ORDER BY created_at`);
  const {rows:heat}=await db.query(`SELECT round(pickup_lat::numeric,2) lat,round(pickup_lng::numeric,2) lng,count(*)::int n FROM rides
    WHERE created_at>now()-interval '2 hours' AND pickup_lat IS NOT NULL AND pickup_lng IS NOT NULL GROUP BY 1,2`);
  return reply({fleet,active,heat});
}
async function report(db){
  const {rows:performance}=await db.query(`WITH offers AS (
    SELECT o.captain_id,count(*)::int offers,count(*) FILTER(WHERE EXISTS(
      SELECT 1 FROM ride_events e WHERE e.ride_id=o.ride_id AND e.actor_id=o.captain_id AND e.status='accepted'))::int accepted,
      count(*) FILTER(WHERE EXISTS(SELECT 1 FROM ride_events e WHERE e.ride_id=o.ride_id AND e.actor_id=o.captain_id AND e.status='searching' AND e.note<>'Captain declined this ride.'))::int cancelled
    FROM ride_offers o WHERE o.offered_at>now()-interval '30 days' AND o.decision<>'withdrawn' GROUP BY o.captain_id)
    SELECT a.name,a.vehicle_no,o.offers,o.accepted,o.cancelled,
      (SELECT count(*) FROM rides r WHERE r.captain_id=a.id AND r.status='completed' AND r.created_at>now()-interval '30 days') completed,
      (SELECT round(avg(rating),1) FROM ride_reviews v WHERE v.captain_id=a.id) rating
    FROM offers o JOIN accounts a ON a.id=o.captain_id ORDER BY o.accepted DESC`);
  const {rows:days}=await db.query(`WITH events AS (
    SELECT ride_id,min(created_at) FILTER(WHERE status='accepted') matched,min(created_at) FILTER(WHERE status='arrived') arrived
    FROM ride_events WHERE created_at>=now()-interval '31 days' GROUP BY ride_id
  ),waits AS (
    SELECT (coalesce(scheduled_at,created_at) AT TIME ZONE 'Asia/Kolkata')::date d,
      round(avg(extract(epoch FROM matched-coalesce(scheduled_at,created_at))/60),1) match_min,
      round(avg(extract(epoch FROM arrived-coalesce(scheduled_at,created_at))/60),1) wait_min
    FROM rides JOIN events ON ride_id=id WHERE matched>=coalesce(scheduled_at,created_at) GROUP BY 1
  ),totals AS (
    SELECT (paid_at AT TIME ZONE 'Asia/Kolkata')::date d,
    sum(coalesce(revised_fare,fare)+coalesce(wait_fee_paise,0)/100.0) cash,sum(commission) commission
    FROM rides WHERE payment_status='collected' AND payment_method='cash' AND paid_at>now()-interval '31 days' GROUP BY 1
  ) SELECT d::text AS "day",coalesce(cash,0) cash,coalesce(commission,0) commission,match_min,wait_min
    FROM waits FULL JOIN totals USING(d) WHERE d>=(now() AT TIME ZONE 'Asia/Kolkata')::date-29 ORDER BY d DESC`);
  return reply({days,performance});
}
export async function GET(request){
  const db=getDb(),p=new URL(request.url).searchParams,mode=p.get('mode');
  const u=await loadUser(db,request);
  if(!u||u.status!=='active')return reply({error:'Sign in required.'},401);
  if(mode==='board'||mode==='report'){
    if(u.role!=='admin')return reply({error:'Admin only.'},403);
    return mode==='board'?board(db):report(db);
  }
  if(u.role!=='customer')return reply({error:'Customers only.'},403);
  if(mode==='nearby'){
    if(!await withinLimit(db,request,'nearby',100,u.id))return reply({error:'Please wait.'},429);
    return nearby(db,p);
  }
  if(mode!=='stream'||p.get('map')!=='1'||p.has('road')||!/^RD-[A-F0-9]{16}$/.test(p.get('id')||''))return reply({},400);
  if(!await withinLimit(db,request,'trip-stream',90,u.id))return reply({},429);
  let stopped=false;
  const enc=new TextEncoder();
  const body=new ReadableStream({
    async start(c){
      try{
        for(let i=0;i<7&&!stopped&&!request.signal.aborted;i++){
          const result=await liveTripPosition(db,u,request);
          const data=await result.json();
          if(stopped||request.signal.aborted)break;
          c.enqueue(enc.encode('retry: 1800\ndata: '+JSON.stringify(data)+'\n\n'));
          if(!data.trip||!result.ok||i===6)break;
          await new Promise(done=>setTimeout(done,3000));
        }
      }catch{ /* reconnect and use the regular authenticated snapshot */ }
      finally{if(!stopped)c.close();}
    },cancel(){stopped=true;}
  });
  return new Response(body,{headers:{...headers,'Content-Type':'text/event-stream','X-Accel-Buffering':'no'}});
}
