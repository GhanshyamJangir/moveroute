import {getDb} from '../../../lib/db.js';
import {loadUser} from '../../../lib/auth.js';
export const runtime='nodejs';
export const dynamic='force-dynamic';
export async function GET(request){
  const db=getDb();
  const user=await loadUser(db,request);
  if(user?.role!=='admin'||user.status!=='active')return Response.json({error:'Not authorized.'},{status:403});
  const {rows}=await db.query(`SELECT
  count(*) FILTER (WHERE role='customer')::int AS customers,
  count(*) FILTER (WHERE role='picker')::int AS captains,
  count(*) FILTER (WHERE role='picker' AND status='active')::int AS approved_captains,
  count(*) FILTER (WHERE role='picker' AND status='pending')::int AS pending_captains
  FROM accounts`);
  return Response.json(rows[0],{headers:{'Cache-Control':'no-store'}});
}
