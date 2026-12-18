import {api} from '/lib/ui.js';

const labels={ride_fare:'Ride fare',ride_prepaid:'Prepay ride fare',wallet_topup:'Add to MoveRoute Wallet',commission_due:'Pay MoveRoute platform dues',daily_pass:'24-hour Ride Pass',parcel_pass:'24-hour Parcel Pass'};
const upiDisplay={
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

function verify(result){
  return api('/api/payment-verify',{
    orderId:result.razorpay_order_id,paymentId:result.razorpay_payment_id,signature:result.razorpay_signature
  });
}

async function waitForCapture(orderId){
  if(!orderId)return {paid:false};
  for(let attempt=0;attempt<4;attempt++){
    if(attempt)await new Promise(resolve=>setTimeout(resolve,2000));
    const status=await api('/api/payment-status',{orderId}).catch(()=>null);
    if(status?.paid)return status;
  }
  return {paid:false};
}

async function completePayment(result,orderId){
  if(result.razorpay_payment_id&&result.razorpay_order_id&&result.razorpay_signature){
    const verified=await verify(result).catch(()=>null);
    if(verified?.paid)return verified;
  }
  return waitForCapture(orderId);
}

export async function openRazorpay(purpose,rideId,details={}){
  const capacitor=window.Capacitor;
  const android=capacitor?.getPlatform?.()==='android';
  const native=android&&capacitor.isPluginAvailable?.('MoveRoutePayment')?capacitor.Plugins?.MoveRoutePayment||capacitor.registerPlugin?.('MoveRoutePayment'):null;
  if(android&&!native)throw Error('Update the MoveRoute app to use in-app UPI payment.');
  const order=await api('/api/payment-order',{purpose,rideId,...details});
  if(typeof order.paid==='boolean')return order.paid?order:waitForCapture(order.orderId);
  const prefill={...order.prefill};
  if(prefill.contact&&prefill.email)prefill.method='upi';
  const options={
    key:order.key,amount:order.amount,currency:'INR',order_id:order.orderId,
    name:'MoveRoute',description:labels[purpose],prefill,
    ...(order.prefill?.contact?{readonly:{contact:true},hidden:{contact:true}}:{}),
    config:{display:upiDisplay},theme:{color:'#94640c'}
  };
  if(native){
    const result=await native.open(options);
    if(result.cancelled||result.failed)return result;
    return completePayment(result,order.orderId);
  }
  await loadCheckout();
  if(typeof window.Razorpay!=='function')throw Error('Razorpay Checkout is unavailable.');
  return new Promise((resolve,reject)=>{
    let checking=false,failed=false;
    const checkout=new window.Razorpay({
      ...options,
      modal:{ondismiss:()=>{if(!checking)resolve(failed?{failed:true}:{cancelled:true});}},
      handler:result=>{checking=true;completePayment(result,order.orderId).then(resolve,reject);}
    });
    checkout.on?.('payment.failed',()=>{failed=true;});
    checkout.open();
  });
}
