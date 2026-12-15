import {getDb} from '../../../lib/db.js';
import {loadUser} from '../../../lib/auth.js';
export const runtime='nodejs';export const dynamic='force-dynamic';
export async function GET(request){try{
 const db=getDb(),u=await loadUser(db,request);
 if(u?.role!=='admin'||u.status!=='active')return Response.json({error:'Admin only.'},{status:403});
 const {rows}=await db.query(`SELECT date_trunc('day',created_at)::date AS day,
 count(*)::int bookings, count(*) FILTER(WHERE status='completed')::int completed,
 count(*) FILTER(WHERE status='cancelled')::int cancelled,
 COALESCE(sum(fare) FILTER(WHERE payment_status='collected'),0)::bigint AS collected_fare,
 COALESCE(sum(commission) FILTER(WHERE payment_status='collected'),0)::bigint AS commission
 FROM rides WHERE created_at>=now()-interval '90 days' GROUP BY 1 ORDER BY 1 DESC`);
 return Response.json({days:rows},{headers:{'Cache-Control':'private, no-store'}});
 }catch(e){console.error('Ride report failed:',e.name);return Response.json({error:'Report unavailable.'},{status:500});}}
