import {getDb} from '../../../lib/db.js';
import {loadUser} from '../../../lib/auth.js';
export const runtime='nodejs';
export const dynamic='force-dynamic';
export async function GET(request){
  try{
    const db=getDb();const user=await loadUser(db,request);
    if(!user||user.role!=='picker')return Response.json({error:'Captain login required'},{status:401});
    const {rows:[captain]}=await db.query('SELECT vehicle_type,vehicle_no FROM accounts WHERE id=$1 AND role=$2',[user.id,'picker']);
    return Response.json({vehicleType:captain?.vehicle_type||null,vehicleNumber:captain?.vehicle_no||null},{headers:{'Cache-Control':'no-store'}});
  }catch{return Response.json({error:'Vehicle unavailable'},{status:503});}
}
