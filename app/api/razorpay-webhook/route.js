import {getDb} from '../../../lib/db.js';
import {razorpayWebhook} from '../../../lib/ride-settlement.js';

export const runtime='nodejs';

export async function POST(request){
  try{return await razorpayWebhook(getDb(),request);}
  catch(error){
    console.error('Razorpay webhook processing failed',error.code||error.name);
    return Response.json({error:'Payment processing is temporarily unavailable.'},{status:503});
  }
}
