import {captainTripEarningsPaise,rideFullyPaid,totalRidePaise} from '../public/lib/ride-trip-fare.js';
import {sendEmail} from './mailer.js';

const inr=amount=>new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR'}).format(Number(amount));
const html=value=>String(value??'').replace(/[&<>"']/g,character=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[character]));
const methods={cash:'Cash',upi:'Direct UPI',razorpay:'Razorpay',wallet:'MoveRoute Wallet'};

export async function sendRideCompletionEmails(db,id){
  try{
    const {rows:[ride]}=await db.query(`SELECT r.id,r.pickup_address,r.drop_address,r.fare,r.commission,r.wait_fee_paise,r.revised_fare,r.payment_status,r.adjustment_paid_at,r.adjustment_payment_method,
      r.payment_method,r.paid_at,c.name AS customer_name,c.email AS customer_email,
      p.name AS captain_name,p.email AS captain_email,p.vehicle_no
      FROM rides r JOIN accounts c ON c.id=r.customer_id LEFT JOIN accounts p ON p.id=r.captain_id
      WHERE r.id=$1 AND r.status='completed' AND r.payment_status='collected'`,[id]);
    if(!ride||!rideFullyPaid(ride))return;
    const time=new Intl.DateTimeFormat('en-IN',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Kolkata'}).format(new Date(ride.adjustment_paid_at||ride.paid_at));
    const fields=[
      ['Ride',ride.id],['Paid on',time],['Customer',ride.customer_name],
      ['Captain',ride.captain_name],['Vehicle',ride.vehicle_no],
      ['Pickup',ride.pickup_address],['Drop',ride.drop_address],
      ['Payment',[methods[ride.payment_method],methods[ride.adjustment_payment_method]].filter(Boolean).join(' + ')],
      ['Pickup waiting',inr(Number(ride.wait_fee_paise)/100)],['Total paid',inr(totalRidePaise(ride)/100)]
    ];
    const invoice=`<!doctype html><html lang="en-IN"><meta charset="utf-8"><title>MoveRoute ride invoice</title>
      <body style="font:16px Arial,sans-serif;margin:32px"><h1>MoveRoute Ride Invoice</h1>
      <dl>${fields.map(([label,value])=>`<dt><strong>${html(label)}</strong></dt><dd>${html(value||'—')}</dd>`).join('')}</dl>
      <p>Payment receipt for this ride.</p></body></html>`;
    await Promise.all([
      sendEmail({to:ride.customer_email,subject:'MoveRoute ride invoice '+ride.id,
        lines:fields.map(([label,value])=>label+': '+(value||'—')),
        attachments:[{filename:ride.id+'-invoice.html',content:invoice,contentType:'text/html; charset=utf-8'}]}),
      sendEmail({to:ride.captain_email,subject:'MoveRoute ride completed '+ride.id,
        lines:['Ride: '+ride.id,'Customer: '+ride.customer_name,'Payment recorded: '+time,
          'Fare: '+inr(totalRidePaise(ride)/100),'Commission: '+inr(ride.commission),'Net: '+inr(captainTripEarningsPaise(ride)/100)]})
    ]);
  }catch(error){
    console.error('Ride completion email failed:',error.name);
  }
}
