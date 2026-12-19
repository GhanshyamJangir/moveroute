import {totalRidePaise} from '../public/lib/ride-trip-fare.js';
import {captainDuesPolicy,expireCaptainDues} from './captain-dues.js';
import {sendRideCompletionEmails} from './ride-completion-mail.js';
import {createHmac,randomUUID,timingSafeEqual} from 'node:crypto';

const output=(body,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'private, no-store'}});
const fail=(error,status=422)=>output({error},status);
const rideIdPattern=/^RD-[0-9A-F]{16}$/;
const orderIdPattern=/^order_[A-Za-z0-9]+$/;
const paymentIdPattern=/^pay_[A-Za-z0-9]+$/;
const customerPaymentPurposes=['ride_fare','ride_prepaid','wallet_topup'];
const refundIdPattern=/^rfnd_[A-Za-z0-9]+$/;
const MAX_PAYMENT_PAISE=100_000_000;

export function validSignature(secret,body,signature){
  if(!secret||typeof signature!=='string'||!/^[a-f0-9]{64}$/i.test(signature))return false;
  return timingSafeEqual(createHmac('sha256',secret).update(body).digest(),Buffer.from(signature,'hex'));
}
const passPlans={
  daily_pass:{pricePaise:3500,expiry:'drive_pass_until'},
  parcel_pass:{pricePaise:2100,expiry:'parcel_pass_until'}
};
export const passPricePaise=purpose=>Object.hasOwn(passPlans,purpose)?passPlans[purpose].pricePaise:null;
export const razorpayReady=()=>Boolean(process.env.RAZORPAY_KEY_ID&&process.env.RAZORPAY_KEY_SECRET&&process.env.RAZORPAY_WEBHOOK_SECRET);
export const rideFareOnline=()=>razorpayReady()&&process.env.RAZORPAY_RIDE_FARE_ENABLED==='true';

export const customerWalletEnabled=()=>razorpayReady()&&process.env.MOVEROUTE_CUSTOMER_WALLET_ENABLED==='true';

export async function customerWalletBalance(db,id){
  const {rows:[row]}=await db.query('SELECT COALESCE(sum(amount_paise),0) AS amount FROM customer_wallet_ledger WHERE customer_id=$1',[id]);
  return Number(row.amount);
}
export async function customerWalletEntry(db,id,reference,kind,amount){
  await db.query(`INSERT INTO customer_wallet_ledger(customer_id,reference,kind,amount_paise)
    VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING`,[id,reference,kind,amount]);
}
export async function settlePrepaidRide(db,ride){
  if(!await lockCaptain(db,ride.captain_id))throw Error('Captain settlement account unavailable.');
  const {rows:[order]}=ride.payment_method==='razorpay'
    ?await db.query(`SELECT o.id,o.amount_paise,
      (SELECT COALESCE(sum(f.amount_paise),0) FROM razorpay_refunds f WHERE f.order_id=o.id) AS refunded
      FROM razorpay_orders o WHERE o.ride_id=$1 AND o.purpose='ride_prepaid' AND o.captured_at IS NOT NULL`,[ride.id])
    :{rows:[]};
  if(ride.payment_method==='razorpay'&&!order)throw Error('Captured ride payment unavailable.');
  const prepaidPaise=Number(ride.fare)*100;
  const recognizedPaise=ride.payment_method==='wallet'?Math.min(prepaidPaise,totalRidePaise(ride)):prepaidPaise;
  const net=Math.max(0,recognizedPaise-Number(ride.commission)*100);
  const priorRefund=order?Math.floor(net*Number(order.refunded)/order.amount_paise):0;
  await ledger(db,ride.captain_id,order?.id||ride.id,'online_ride_earnings',net-priorRefund);
}

async function vendor(path,body){
  const response=await fetch('https://api.razorpay.com/v1/'+path,{
    method:body?'POST':'GET',
    headers:{Authorization:'Basic '+Buffer.from(process.env.RAZORPAY_KEY_ID+':'+process.env.RAZORPAY_KEY_SECRET).toString('base64'),'Content-Type':'application/json'},
    ...(body?{body:JSON.stringify(body)}:{}),cache:'no-store',signal:AbortSignal.timeout(7500)
  });
  if(!response.ok)throw Error('Razorpay is unavailable. Try again shortly.');
  return response.json();
}

export async function inspectDuesCheckout(orderId){
  if(!orderIdPattern.test(orderId))throw Error('Invalid Razorpay order.');
  if(!process.env.RAZORPAY_KEY_ID||!process.env.RAZORPAY_KEY_SECRET){
    throw Error('Set RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET locally to verify the existing dues checkout.');
  }
  const {items}=await vendor('orders/'+orderId+'/payments');
  if(!Array.isArray(items))throw Error('Could not verify the existing Razorpay checkout.');
  return items.every(payment=>payment.status==='failed');
}

export async function transaction(db,work){
  const client=await db.connect();
  try{
    await client.query('BEGIN');
    const result=await work(client);
    await client.query('COMMIT');
    return result;
  }catch(error){await client.query('ROLLBACK');throw error;}
  finally{client.release();}
}
export async function lockCaptain(db,id){
  const {rows:[row]}=await db.query("SELECT drive_pass_until,parcel_pass_until FROM accounts WHERE id=$1 AND role='picker' FOR UPDATE",[id]);
  return row;
}
export async function balance(db,id){
  const {rows:[row]}=await db.query('SELECT COALESCE(sum(amount_paise),0) AS amount FROM captain_ledger WHERE captain_id=$1',[id]);
  return Number(row.amount);
}
export async function ledger(db,captain,reference,kind,amount){
  if(!amount)return;
  await db.query(`INSERT INTO captain_ledger(captain_id,reference,kind,amount_paise) VALUES($1,$2,$3,$4)
    ON CONFLICT(captain_id,reference,kind) DO NOTHING`,[captain,reference,kind,amount]);
}
const passActive=(account,purpose)=>new Date(account?.[passPlans[purpose]?.expiry]).getTime()>Date.now();
export function bookingCommission(booking,passUntil,now=Date.now()){
  return new Date(passUntil).getTime()>now?3:Number(booking.base_commission??booking.commission);
}
export async function recordCollectedRide(db,ride,method,orderId=null){
  if(!await lockCaptain(db,ride.captain_id))throw Error('Captain settlement account unavailable.');
  const commission=Math.max(0,Number(ride.commission))*100;
  if(method==='razorpay')await ledger(db,ride.captain_id,orderId,'online_ride_earnings',totalRidePaise(ride)-commission);
  else await ledger(db,ride.captain_id,ride.id,'ride_commission',-commission);
  await db.query("UPDATE rides SET payment_method=$1,payment_status='collected',paid_at=now(),updated_at=now() WHERE id=$2",[method,ride.id]);
}
export async function recordDeliveredParcel(db,parcel){
  if(!await lockCaptain(db,parcel.captain_id))throw Error('Captain settlement account unavailable.');
  await ledger(db,parcel.captain_id,parcel.id,'parcel_commission',-Math.max(0,Number(parcel.commission))*100);
}
async function activatePass(db,id,purpose){
  const column=passPlans[purpose].expiry;
  await db.query(`UPDATE accounts SET ${column}=GREATEST(now(),COALESCE(${column},now()))+interval '24 hours'
    WHERE id=$1`,[id]);
}

export async function walletInfo(db,user){
  if(user?.role!=='picker'||user.status!=='active')return fail('Captain sign-in required.',403);
  await expireCaptainDues(db,user.id);
  const [{rows:[account]},{rows:entries},{rows:pending}]=await Promise.all([
    db.query(`SELECT drive_pass_until,parcel_pass_until,captain_dues_due_at,captain_dues_blocked_at,
      captain_dues_allowed(captain_dues_blocked_at,captain_dues_due_at) AS dues_allowed FROM accounts WHERE id=$1`,[user.id]),
    db.query('SELECT reference,kind,amount_paise,created_at FROM captain_ledger WHERE captain_id=$1 ORDER BY id DESC LIMIT 30',[user.id]),
    db.query("SELECT purpose,amount_paise FROM razorpay_orders WHERE payer_id=$1 AND captured_at IS NULL AND retired_at IS NULL AND purpose IN ('daily_pass','parcel_pass','commission_due')",[user.id])
  ]);
  return output({balancePaise:await balance(db,user.id),duesPolicy:captainDuesPolicy(account),passes:Object.fromEntries(Object.entries(passPlans).map(([purpose,plan])=>[purpose,{until:account?.[plan.expiry],pricePaise:plan.pricePaise}])),online:razorpayReady(),pending,entries});
}

export async function payFromBalance(db,user,body){
  if(user?.role!=='picker'||user.status!=='active')return fail('Captain sign-in required.',403);
  const {purpose}=body;
  const price=passPricePaise(purpose);
  if(!price)return fail('Invalid Daily Pass.');
  return transaction(db,async client=>{
    const captain=await lockCaptain(client,user.id);
    if(!captain)return fail('Captain account unavailable.',409);
    if(passActive(captain,purpose))return fail('Your Daily Pass is already active.',409);
    const {rows:[pending]}=await client.query("SELECT id FROM razorpay_orders WHERE payer_id=$1 AND purpose=$2 AND captured_at IS NULL",[user.id,purpose]);
    if(pending)return fail('Resume the existing Razorpay checkout for this pass.',409);
    const {rows:[reserve]}=await client.query("SELECT amount_paise FROM captain_payouts WHERE captain_id=$1 AND status IN ('requested','approved')",[user.id]);
    if(reserve&&await balance(client,user.id)-price<Number(reserve.amount_paise))return fail('This amount is reserved for your withdrawal. Pay for the pass online or wait for the withdrawal to finish.',409);
    await ledger(client,user.id,'pass-'+randomUUID(),purpose,-price);
    await activatePass(client,user.id,purpose);
    return output({ok:true,debitedPaise:price,balancePaise:await balance(client,user.id)});
  });
}

export async function createCheckout(db,user,body){
  if(user?.status!=='active')return fail('Sign in to continue.',401);
  if(!razorpayReady())return fail('Razorpay is not configured yet.',503);
  const {purpose,rideId}=body;
  if(customerPaymentPurposes.includes(purpose)){
    if(user.role!=='customer')return fail('Customer sign-in required.',403);
    if(purpose==='wallet_topup'&&!customerWalletEnabled())return fail('Wallet top-ups are unavailable.',403);
    if(purpose!=='wallet_topup'&&(typeof rideId!=='string'||!rideIdPattern.test(rideId)))return fail('Invalid ride.',422);
  }else if(user.role!=='picker'||!['daily_pass','parcel_pass','commission_due'].includes(purpose))return fail('Checkout is unavailable.',403);
  const contact=/^[6-9]\d{9}$/.test(user.phone||'')?'+91'+user.phone:undefined;
  const prefill={name:user.name||undefined,email:user.email||undefined,contact};
  let resumeOrder;
  const result=await transaction(db,async client=>{
    let amount,captainId=user.id,existing;
    if(purpose==='ride_fare'){
      const {rows:[ride]}=await client.query("SELECT * FROM rides WHERE id=$1 AND customer_id=$2 AND status='completed' FOR UPDATE",[rideId,user.id]);
      if(!ride||!ride.captain_id||ride.payment_status==='collected')return fail('This ride does not have a pending fare.',409);
      amount=totalRidePaise(ride);
      captainId=ride.captain_id;
      ({rows:[existing]}=await client.query("SELECT id,amount_paise FROM razorpay_orders WHERE ride_id=$1 AND payer_id=$2 AND purpose='ride_fare' AND captured_at IS NULL",[rideId,user.id]));
      if(!existing&&!rideFareOnline())return fail('Online ride payment is unavailable.',403);
    }else if(purpose==='ride_prepaid'){
      const {rows:[ride]}=await client.query("SELECT * FROM rides WHERE id=$1 AND customer_id=$2 AND status='awaiting_payment' FOR UPDATE",[rideId,user.id]);
      if(!ride)return fail('This ride has no pending prepayment.',409);
      if(ride.scheduled_at&&new Date(ride.scheduled_at).getTime()<=Date.now())return fail('Pickup time has passed. Cancel and choose a new time.',409);
      amount=Number(ride.fare)*100;
      captainId=null;
      ({rows:[existing]}=await client.query("SELECT id,amount_paise FROM razorpay_orders WHERE ride_id=$1 AND payer_id=$2 AND purpose='ride_prepaid' AND captured_at IS NULL",[rideId,user.id]));
      if(!existing&&!rideFareOnline())return fail('Online ride payment is unavailable.',403);
    }else if(purpose==='wallet_topup'){
      await client.query('SELECT id FROM accounts WHERE id=$1 FOR UPDATE',[user.id]);
      captainId=null;
      amount=body.amountPaise;
      if(!Number.isSafeInteger(amount)||amount<100||amount>500000)return fail('Enter an amount between ₹1 and ₹5,000.');
      ({rows:[existing]}=await client.query("SELECT id,amount_paise FROM razorpay_orders WHERE payer_id=$1 AND purpose='wallet_topup' AND amount_paise=$2 AND captured_at IS NULL AND created_at > now()-interval '30 minutes' ORDER BY created_at DESC LIMIT 1",[user.id,amount]));
    }else{
      const account=await lockCaptain(client,user.id);
      if(!account)return fail('Captain account unavailable.',409);
      ({rows:[existing]}=await client.query('SELECT id,amount_paise FROM razorpay_orders WHERE payer_id=$1 AND purpose=$2 AND captured_at IS NULL AND retired_at IS NULL',[user.id,purpose]));
      if(!existing&&passPricePaise(purpose)&&passActive(account,purpose))return fail('Your Daily Pass is already active.',409);
      amount=passPricePaise(purpose);
      if(amount===null){
        const dues=-await balance(client,user.id);
        if(dues<=0)return fail('There are no outstanding platform dues.',409);
        amount=Math.max(100,dues);
      }
    }
    if(existing){
      resumeOrder=existing;
      return output({orderId:existing.id,amount:existing.amount_paise,key:process.env.RAZORPAY_KEY_ID,prefill});
    }
    if(!Number.isSafeInteger(amount)||amount<100||amount>MAX_PAYMENT_PAISE)return fail('There is no payable amount within the checkout limits.',409);
    const order=await vendor('orders',{amount,currency:'INR',receipt:randomUUID(),partial_payment:false,notes:{purpose}});
    if(!orderIdPattern.test(order.id)||order.currency!=='INR'||order.amount!==amount)throw Error('Razorpay returned an invalid order.');
    await client.query('INSERT INTO razorpay_orders(id,payer_id,captain_id,purpose,ride_id,amount_paise) VALUES($1,$2,$3,$4,$5,$6)',
      [order.id,user.id,captainId,purpose,['ride_fare','ride_prepaid'].includes(purpose)?rideId:null,amount]);
    return output({orderId:order.id,amount,key:process.env.RAZORPAY_KEY_ID,prefill},201);
  });
  if(resumeOrder){
    const status=await reconcileCheckout(db,resumeOrder);
    if(status.paid||status.authorized)return output({paid:status.paid,orderId:resumeOrder.id});
  }
  return result;
}

async function reconcileCheckout(db,order){
  if(order.payment_id)return {paid:true};
  const {items}=await vendor('orders/'+order.id+'/payments');
  if(!Array.isArray(items))throw Error('Could not verify the existing payment.');
  const captured=items.find(payment=>paymentMatches(order,payment));
  if(captured){
    if(await completeCapture(db,captured)!=='paid')throw Error('Payment could not be matched to this order.');
    return {paid:true};
  }
  return {paid:false,authorized:items.some(payment=>payment.order_id===order.id&&payment.status==='authorized')};
}

export async function checkoutStatus(db,user,body){
  if(user?.status!=='active')return fail('Sign in to continue.',401);
  if(typeof body.orderId!=='string'||!orderIdPattern.test(body.orderId))return fail('Invalid payment order.');
  const {rows:[order]}=await db.query('SELECT id,amount_paise,payment_id FROM razorpay_orders WHERE id=$1 AND payer_id=$2',[body.orderId,user.id]);
  if(!order)return fail('Payment order not found.',404);
  const status=await reconcileCheckout(db,order);
  return output({paid:status.paid});
}

export function paymentMatches(order,payment){
  return payment?.status==='captured'&&payment.captured===true&&paymentIdPattern.test(payment.id)&&
    payment.order_id===order.id&&payment.currency==='INR'&&payment.amount===order.amount_paise;
}

async function completeCapture(db,payment){
  let completedRideId;
  const result=await transaction(db,async client=>{
    const {rows:[order]}=await client.query('SELECT * FROM razorpay_orders WHERE id=$1 FOR UPDATE',[payment.order_id]);
    if(!order)return 'not_found';
    if(!paymentMatches(order,payment))return 'mismatch';
    if(order.payment_id)return order.payment_id===payment.id?'paid':'mismatch';
    if(order.purpose==='ride_fare'){
      const {rows:[ride]}=await client.query("SELECT * FROM rides WHERE id=$1 AND customer_id=$2 AND captain_id=$3 AND status='completed' FOR UPDATE",
        [order.ride_id,order.payer_id,order.captain_id]);
      if(!ride||ride.payment_status==='collected')return 'mismatch';
      await recordCollectedRide(client,ride,'razorpay',order.id);
      completedRideId=ride.id;
      await client.query('INSERT INTO ride_events(id,ride_id,actor_id,status,note) VALUES($1,$2,$3,$4,$5)',
        [randomUUID(),ride.id,order.payer_id,'payment_collected','Online fare paid through Razorpay.']);
      for(const recipient of [order.payer_id,order.captain_id]){
        await client.query(`INSERT INTO app_notifications(id,recipient_id,service,booking_id,event_type,title,body)
          VALUES($1,$2,'rides',$3,'payment_collected','Payment received','Ride fare was paid online.')`,
          [randomUUID(),recipient,ride.id]);
      }
    }else if(order.purpose==='ride_prepaid'){
      const {rows:[ride]}=await client.query('SELECT * FROM rides WHERE id=$1 AND customer_id=$2 FOR UPDATE',[order.ride_id,order.payer_id]);
      if(!ride||!['awaiting_payment','cancelled'].includes(ride.status))return 'mismatch';
      const expired=ride.scheduled_at&&new Date(ride.scheduled_at).getTime()<=Date.now();
      const status=ride.status==='cancelled'||expired?'cancelled':ride.scheduled_at?'scheduled':'searching';
      await client.query(`UPDATE rides SET status=$2,payment_method='razorpay',payment_status='collected',paid_at=now(),
        cancelled_reason=CASE WHEN $3 AND status='awaiting_payment' THEN 'Scheduled pickup time passed before payment confirmation.' ELSE cancelled_reason END,updated_at=now()
        WHERE id=$1`,[ride.id,status,Boolean(expired)]);
      await client.query('INSERT INTO ride_events(id,ride_id,actor_id,status,note) VALUES($1,$2,$3,$4,$5)',
        [randomUUID(),ride.id,order.payer_id,status,status==='cancelled'?'Prepayment captured. Refund required.':'Booking confirmed after payment.']);
    }else if(order.purpose==='wallet_topup'){
      await client.query('SELECT id FROM accounts WHERE id=$1 FOR UPDATE',[order.payer_id]);
      await customerWalletEntry(client,order.payer_id,order.id,'topup',order.amount_paise);
    }else{
      if(!await lockCaptain(client,order.captain_id))return 'mismatch';
      if(passPricePaise(order.purpose))await activatePass(client,order.captain_id,order.purpose);
      else await ledger(client,order.captain_id,order.id,'dues_payment',order.amount_paise);
    }
    await client.query('UPDATE razorpay_orders SET payment_id=$2,captured_at=now() WHERE id=$1',[order.id,payment.id]);
    return 'paid';
  });
  if(completedRideId)await sendRideCompletionEmails(db,completedRideId);
  return result;
}
export async function verifyCheckout(db,user,body){
  if(user?.status!=='active')return fail('Sign in to continue.',401);
  const {orderId,paymentId,signature}=body;
  if(!orderIdPattern.test(orderId)||!paymentIdPattern.test(paymentId))return fail('Invalid payment details.');
  const {rows:[order]}=await db.query('SELECT id,payment_id FROM razorpay_orders WHERE id=$1 AND payer_id=$2',[orderId,user.id]);
  if(!order)return fail('Payment order not found.',404);
  if(!validSignature(process.env.RAZORPAY_KEY_SECRET,order.id+'|'+paymentId,signature))return fail('Invalid Razorpay signature.',403);
  if(order.payment_id===paymentId)return output({paid:true});
  const payment=await vendor('payments/'+paymentId);
  if(payment.id!==paymentId||payment.order_id!==order.id)return fail('Payment could not be matched to this order.',409);
  if(payment.status==='authorized')return output({paid:false},202);
  const result=await completeCapture(db,payment);
  return result==='paid'?output({paid:true}):fail('Payment could not be matched to this order.',409);
}

async function applyRefund(db,refund){
  if(!refundIdPattern.test(refund?.id)||!paymentIdPattern.test(refund?.payment_id)||refund.status!=='processed'
    ||!Number.isSafeInteger(refund.amount)||refund.amount<=0||(refund.currency&&refund.currency!=='INR'))return false;
  return transaction(db,async client=>{
    const {rows:[order]}=await client.query('SELECT * FROM razorpay_orders WHERE payment_id=$1 FOR UPDATE',[refund.payment_id]);
    if(!order)return false;
    const {rows:[existing]}=await client.query('SELECT id FROM razorpay_refunds WHERE id=$1',[refund.id]);
    if(existing)return true;
    const {rows:[prior]}=await client.query('SELECT COALESCE(sum(amount_paise),0) AS total FROM razorpay_refunds WHERE order_id=$1',[order.id]);
    const previous=Number(prior.total),after=previous+refund.amount;
    if(after>order.amount_paise)return false;
    let debit=0,captainId=order.captain_id;
    let prepaidNet=null;
    if(order.purpose==='ride_prepaid'){
      const {rows:[ride]}=await client.query('SELECT captain_id,fare,commission FROM rides WHERE id=$1 FOR UPDATE',[order.ride_id]);
      captainId=ride?.captain_id;
      if(ride)prepaidNet=Math.max(0,Number(ride.fare)-Number(ride.commission))*100;
      if(after===order.amount_paise)await client.query(`UPDATE rides SET status='cancelled',offer_expires_at=NULL,
        cancelled_reason='Online payment refunded.',updated_at=now() WHERE id=$1
        AND status IN ('scheduled','searching','offered','accepted','arrived')`,[order.ride_id]);
    }
    if(order.purpose==='wallet_topup'){
      await client.query('SELECT id FROM accounts WHERE id=$1 FOR UPDATE',[order.payer_id]);
      await customerWalletEntry(client,order.payer_id,refund.id,'topup_refund',-refund.amount);
    }else if(['ride_fare','ride_prepaid'].includes(order.purpose)){
      const {rows:[credit]}=await client.query("SELECT amount_paise FROM captain_ledger WHERE captain_id=$1 AND reference=$2 AND kind='online_ride_earnings'",[captainId,order.id]);
      const net=credit?(prepaidNet??Number(credit.amount_paise)):0;
      debit=Math.max(0,Math.floor(net*after/order.amount_paise)-Math.floor(net*previous/order.amount_paise));
    }else if(order.purpose==='commission_due')debit=refund.amount;
    if(captainId)await lockCaptain(client,captainId);
    if(passPricePaise(order.purpose)&&after===order.amount_paise){
      const {rows:[later]}=await client.query(`SELECT 1 FROM razorpay_orders WHERE captain_id=$1 AND purpose=$3
        AND captured_at>(SELECT captured_at FROM razorpay_orders WHERE id=$2)
        UNION ALL SELECT 1 FROM captain_ledger WHERE captain_id=$1 AND kind=$3 AND amount_paise<0
          AND created_at>(SELECT captured_at FROM razorpay_orders WHERE id=$2) LIMIT 1`,[order.captain_id,order.id,order.purpose]);
      if(!later)await client.query(`UPDATE accounts SET ${passPlans[order.purpose].expiry}=NULL WHERE id=$1`,[order.captain_id]);
    }
    if(captainId)await ledger(client,captainId,refund.id,'payment_refund',-debit);
    await client.query('INSERT INTO razorpay_refunds(id,order_id,amount_paise) VALUES($1,$2,$3)',[refund.id,order.id,refund.amount]);
    return true;
  });
}

export async function razorpayWebhook(db,request){
  const raw=Buffer.from(await request.arrayBuffer());
  if(raw.length>262144)return fail('Webhook too large.',413);
  if(!validSignature(process.env.RAZORPAY_WEBHOOK_SECRET,raw,request.headers.get('x-razorpay-signature')))return fail('Invalid webhook signature.',403);
  let event;
  try{event=JSON.parse(raw.toString('utf8'));}catch{return fail('Invalid webhook JSON.',400);}
  if(event.event==='payment.captured'){
    const payment=event.payload?.payment?.entity;
    if(!payment)return fail('Missing payment.',400);
    if(!payment.order_id)return output({ok:true});
    const result=await completeCapture(db,payment);
    return result==='mismatch'?fail('Payment could not be matched.',409):output({ok:true});
  }
  if(event.event==='refund.processed'){
    const refund=event.payload?.refund?.entity;
    if(!refund)return fail('Missing refund.',400);
    if(await applyRefund(db,refund))return output({ok:true});
    // If capture raced with this event, leave it retryable.
    const payment=paymentIdPattern.test(refund.payment_id)&&razorpayReady()?await vendor('payments/'+refund.payment_id):null;
    if(payment?.order_id){
      const {rows:[known]}=await db.query('SELECT id FROM razorpay_orders WHERE id=$1',[payment.order_id]);
      if(known)return fail('Refund could not yet be applied.',409);
    }
  }
  return output({ok:true});
}
