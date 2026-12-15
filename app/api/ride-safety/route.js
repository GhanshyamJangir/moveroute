import {rideSafetyAction} from '../../../lib/ride-safety-api.js';
export const runtime='nodejs';export const dynamic='force-dynamic';
export async function POST(request){try{return await rideSafetyAction(request);}catch(error){console.error('Ride safety failed:',error.name);return Response.json({error:'Safety service unavailable.'},{status:500});}}
