import {publicRideShare} from '../../../../lib/ride-safety-api.js';
export const runtime='nodejs';export const dynamic='force-dynamic';
export async function GET(request,{params}){try{const {token}=await params;return await publicRideShare(request,token);}catch(error){console.error('Trip share read failed:',error.name);return Response.json({error:'Trip tracking unavailable.'},{status:500});}}
