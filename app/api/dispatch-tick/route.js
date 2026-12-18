import {expireCaptainDues} from '../../../lib/captain-dues.js';
import {timingSafeEqual} from 'node:crypto';
import {runScheduledDispatch} from '../../../lib/ride-api.js';
import {dispatchParcels} from '../../../lib/parcel-dispatch.js';
import {getDb} from '../../../lib/db.js';
export const runtime='nodejs';
export const dynamic='force-dynamic';
const answer=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'no-store'}});
function authorizedTick(request,secret=process.env.CRON_SECRET){
  if(!secret||secret.length<32)return false;
  const token=request.headers.get('authorization')||'';
  const target=`Bearer ${secret}`;
  return Buffer.byteLength(token)===Buffer.byteLength(target)&&timingSafeEqual(Buffer.from(token),Buffer.from(target));
}
export async function GET(request){
  if(!authorizedTick(request))return answer({error:'Unauthorized'},401);
  try {await expireCaptainDues(getDb());const ids=await runScheduledDispatch();const parcels=await dispatchParcels(getDb());return answer({ok:true,processed:ids.length,parcels:parcels.length});}
  catch(error){console.error('Dispatch tick failed',error.code||error.name);return answer({error:'Dispatch unavailable'},503);}
}
