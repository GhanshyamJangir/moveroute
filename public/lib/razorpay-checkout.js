import {api} from '/lib/ui.js';

const labels={ride_fare:'Ride fare',ride_prepaid:'Prepay ride fare',wallet_topup:'Add to MoveRoute Wallet',commission_due:'Clear commission dues',daily_pass:'24-hour Ride Pass',parcel_pass:'24-hour Parcel Pass'};
const rideUpiDisplay={
  blocks:{upi:{name:'Pay with a UPI app',instruments:[{method:'upi'}]}},
  sequence:['block.upi'],
  preferences:{show_default_blocks:false}
};
let loader;
function loadCheckout(){
  if(typeof window.Razorpay==='function')return Promise.resolve();
  if(!loader)loader=new Promise((resolve,reject)=>{
    const script=document.createElement('script');
    script.src='https://checkout.razorpay.com/v1/checkout.js';
    script.async=true;
    script.onload=resolve;
    script.onerror=()=>{loader=null;script.remove();reject(Error('Could not load Razorpay. Check your connection.'));};
    document.head.append(script);
  });
  return loader;
}

export async function openRazorpay(purpose,rideId,details={}){
  const order=await api('/api/payment-order',{purpose,rideId,...details});
  if(typeof order.paid==='boolean')return order;
  await loadCheckout();
  if(typeof window.Razorpay!=='function')throw Error('Razorpay Checkout is unavailable.');
  const customerPayment=['ride_fare','ride_prepaid','wallet_topup'].includes(purpose);
  return new Promise((resolve,reject)=>{
    let checking=false,failed=false;
    const checkout=new window.Razorpay({
      key:order.key,amount:order.amount,currency:'INR',order_id:order.orderId,
      name:'MoveRoute',description:labels[purpose],
      ...(customerPayment?{config:{display:rideUpiDisplay}}:{}),
      theme:{color:'#94640c'},modal:{ondismiss:()=>{if(!checking)resolve(failed&&customerPayment?{failed:true}:{cancelled:true});}},
      handler:async result=>{
        checking=true;
        try{
          resolve(await api('/api/payment-verify',{
            orderId:result.razorpay_order_id,paymentId:result.razorpay_payment_id,signature:result.razorpay_signature
          }));
        }catch(error){reject(error);}
      }
    });
    checkout.on?.('payment.failed',()=>{failed=true;});
    checkout.open();
  });
}
