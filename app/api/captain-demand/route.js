import {getDb} from '../../../lib/db.js';
import {loadUser} from '../../../lib/auth.js';
export const runtime='nodejs';
export const dynamic='force-dynamic';
const result=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'private, no-store'}});
export async function GET(request){
  try{
    const db=getDb();
    const user=await loadUser(db,request);
    if(user?.role!=='picker'||user.status!=='active')return result({error:'Captain sign-in required.'},403);
    // Aggregate pickup points; NEVER send individual passenger locations to captains.
    // ~2.2km grid + minimum 3 rides per cell protects sparse pickup locations.
    // Only completed/accepted/arrived/in_progress rides count as observed demand.
    const {rows}=await db.query(`
      WITH cells AS (
        SELECT round(pickup_lat::numeric / 0.02)::int AS lat_cell,
               round(pickup_lng::numeric / 0.02)::int AS lng_cell
        FROM rides
        WHERE created_at >= NOW() - INTERVAL '7 days'
          AND status IN ('accepted','arrived','in_progress','completed')
          AND pickup_lat IS NOT NULL AND pickup_lng IS NOT NULL
          AND pickup_lat BETWEEN -90 AND 90 AND pickup_lng BETWEEN -180 AND 180
      )
      SELECT (lat_cell * 0.02)::float8 AS lat, (lng_cell * 0.02)::float8 AS lng,
             count(*)::int AS rides
      FROM cells GROUP BY lat_cell,lng_cell HAVING count(*) >= 3
      ORDER BY rides DESC LIMIT 30`);
    return result({days:7,minimum:3,zones:rows.map(r=>({lat:r.lat,lng:r.lng,rides:r.rides}))});
  }catch(error){console.error('Captain demand aggregate:',error.code||error.name);return result({error:'Demand data unavailable.'},503);}
}
