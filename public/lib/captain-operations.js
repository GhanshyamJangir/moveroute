import {captainDuesMessage} from '/lib/captain-dues.js';
import {appPage,pageButton} from '/lib/app-pages.js';
import {openRazorpay} from '/lib/razorpay-checkout.js';
import {bindCaptainCashout,renderCaptainCashout,signedMoney} from '/lib/captain-payouts.js';
import {api,escape} from '/lib/ui.js';

const date=value=>value?new Date(value).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'}):'—';
const money=paise=>new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR'}).format(Number(paise)/100);
const future=value=>new Date(value).getTime()>Date.now();
const documentNames={vehicleRc:'Vehicle RC',drivingLicense:'Driving licence',aadhaarFront:'Aadhaar front',aadhaarBack:'Aadhaar back'};
const faq=[
  ['go-online','How do I go online?','Online kaise jaaun?','Allow location access and renew your live photo if it has expired. Then switch to Online.','Location permission dein aur zarurat ho to live photo renew karein. Phir Online switch karein.'],
  ['decline','Can I decline an offer?','Offer decline kar sakta hoon?','Tap Decline on the offer to let MoveRoute look for another Captain.','Offer par Decline tap karein. MoveRoute doosre Captain ko dhoondhega.'],
  ['otp','Where do I get the pickup OTP?','Pickup OTP kahan milega?','Ask the customer for the pickup code when you reach the pickup location.','Pickup location par pahunchne ke baad customer se OTP lein.'],
  ['payment','How do I record payment?','Payment kaise record karun?','Complete the ride, select Cash or UPI, and confirm after payment is received.','Ride complete karke Cash ya UPI chunein. Payment milne ke baad confirm karein.'],
  ['gps','Why is my location missing?','Meri location kyun nahi dikh rahi?','Keep the app open, stay online, and allow precise location in your phone settings.','App khuli rakhein, Online rahein aur phone settings mein precise location allow karein.'],
  ['pass','How does the Daily Drive Pass work?','Daily Drive Pass kaise kaam karta hai?','Buy a Ride or Parcel Pass using Razorpay or your settlement balance. Each pass is valid for 24 hours.','Razorpay ya wallet se Ride ya Parcel Pass lein. Har pass 24 ghante valid rahega.']
];
const copy={
  en:{performance:'Performance',profile:'Profile information',id:'MoveRoute ID card',documents:'Documents',language:'Language',support:'Support',pass:'Daily Drive Passes',wallet:'Wallet & dues',inactive:'No active pass',until:'Valid until',yes:'Yes',no:'No',helpful:'Was it helpful?',rides:'Completed rides',parcels:'Delivered parcels',rating:'Rating',apply:'Save language'},
  hi:{performance:'काम का रिकॉर्ड',profile:'प्रोफ़ाइल जानकारी',id:'MoveRoute पहचान पत्र',documents:'दस्तावेज़',language:'भाषा',support:'सहायता',pass:'डेली ड्राइव पास',wallet:'वॉलेट और बकाया',inactive:'कोई चालू पास नहीं',until:'वैधता',yes:'हाँ',no:'नहीं',helpful:'क्या यह मददगार था?',rides:'पूरी हुई राइड',parcels:'डिलीवर हुए पार्सल',rating:'रेटिंग',apply:'भाषा सहेजें'}
};

export function mountCaptainProfile(host){
  if(!host)return null;
  let sequence=0;
  let syncPages=()=>{};
  let walletMessage='';
  let paymentInProgress=false;
  const fallbackPasses={daily_pass:{pricePaise:3500},parcel_pass:{pricePaise:2100}};
  const balanceLabel=amount=>amount<0?'Amount due':'Wallet balance';
  const balanceDisplay=amount=>`<p class="wallet-balance${amount<0?' wallet-balance-due':''}"><span>${balanceLabel(amount)}</span> <strong>${signedMoney(amount)}</strong></p>`;
  const updateWalletMessage=message=>{
    walletMessage=message;
    for(const status of host.querySelectorAll('[data-wallet-message]'))status.textContent=message;
  };
  const refresh=async()=>{
    const current=++sequence;
    try{
      const [profileResult,wallet,cashout]=await Promise.all([
        api('/api/captain-profile').catch(()=>null),api('/api/captain-wallet').catch(()=>null),api('/api/captain-cashout').catch(()=>null)
      ]);
      if(current!==sequence)return;
      const {profile:p,stats,feedback}=profileResult||{};
      const language=p?.profile_language==='hi'?'hi':'en',t=copy[language];
      const opened=new Set([...host.querySelectorAll('details[open]')].map(node=>node.dataset.section));
      const section=(key,body)=>appPage(key,t[key],body);
      const menus=['pass','wallet','performance','profile','id','documents','language','support'];
      const pending=purpose=>wallet?.pending?.find(item=>item.purpose===purpose);
      const passControls=Object.entries(wallet?.passes||fallbackPasses).map(([purpose,pass])=>{
        const active=future(pass.until),order=pending(purpose);
        const title=purpose==='daily_pass'?'Ride Pass':'Parcel Pass';
        return `<article class="wallet-pass"><strong>${title} · ${money(pass.pricePaise)}</strong><p>${active?t.until+' '+date(pass.until):'24 hours · ₹3 platform fee per '+(purpose==='daily_pass'?'ride':'parcel')}</p>
          ${wallet?.online&&(!active||order)?`<button type="button" class="button primary" data-wallet-pay="${purpose}">${order?'Resume payment':'Pay online'}</button>`:''}
          ${wallet&&!active&&!order?`<button type="button" class="button secondary" data-wallet-pass="${purpose}" data-pass-price="${pass.pricePaise}">Use wallet balance</button>`:''}</article>`;
      }).join('')+(wallet?'':'<p role="status">Pass activation is temporarily unavailable.</p><button type="button" class="button secondary" data-wallet-retry>Try again</button>');
      const dues=wallet?Math.max(0,-wallet.balancePaise):0;
      const entryNames={ride_commission:'Ride platform fee',parcel_commission:'Parcel platform fee',online_ride_earnings:'Online ride earnings',daily_pass:'Ride Pass',parcel_pass:'Parcel Pass',dues_payment:'Dues payment',payment_refund:'Refund adjustment',bank_payout:'Bank payout',bank_payout_reversal:'Bank transfer returned'};
      const duesMessage=captainDuesMessage(wallet?.duesPolicy);
      const walletPanel=wallet?`${balanceDisplay(wallet.balancePaise)}
        ${duesMessage?`<p>${escape(duesMessage)}</p>`:''}
        ${wallet.online&&dues>0&&dues<100&&!pending('commission_due')?'<p>The minimum online payment is ₹1. Any extra amount goes into your wallet.</p>':''}
        ${wallet.online&&dues>0?`<button type="button" class="button primary" data-wallet-pay="commission_due">${pending('commission_due')?'Resume dues payment':'Pay dues · '+money(Math.max(100,dues))}</button>`:''}
        ${pageButton('cashout',language==='hi'?'बैंक में निकालें':'Withdraw to bank')}
        <ul class="wallet-entries">${wallet.entries.map(entry=>`<li><span>${entry.reference.startsWith('test-fee-reversal:')?(entry.kind==='daily_pass'?'Test Ride Pass reversal':'Test ride fee reversal'):entryNames[entry.kind]||'Adjustment'}<small>${date(entry.created_at)}</small></span><strong>${signedMoney(entry.amount_paise)}</strong></li>`).join('')||'<li>No transactions yet.</li>'}</ul>`:'<p>Wallet is temporarily unavailable.</p>';
      const passPanel=(wallet?balanceDisplay(wallet.balancePaise):'')+passControls;
      host.innerHTML=`<div class="mr-profile-page-list">${menus.map(key=>pageButton(key,escape(t[key]))).join('')}</div>`+
        section('pass',`<p class="wallet-result" data-wallet-message role="status">${escape(walletMessage)}</p>`+passPanel)+
        appPage('cashout',language==='hi'?'बैंक में निकालें':'Withdraw to bank',renderCaptainCashout(cashout))+
        section('wallet',`<p class="wallet-result" data-wallet-message role="status">${escape(walletMessage)}</p>`+walletPanel)+(p?section('performance',`<dl><dt>${t.rides}</dt><dd>${stats.rides}</dd><dt>${t.parcels}</dt><dd>${stats.parcels}</dd><dt>${t.rating}</dt><dd>${escape(stats.rating??'—')}</dd></dl>`)+
        section('profile',`<strong>${escape(p.name)}</strong><p>${escape(p.email)} · ${escape(p.phone)}</p><p>${escape(p.city)} · ${escape(p.vehicle_no)}</p><form data-profile-action="share-ride-photo">
          <label><input type="checkbox" name="sharePhoto" ${p.ride_photo_shared?'checked':''}> Show my onboarding face photo to the assigned customer while their ride is active</label>
          <button class="button secondary">Save photo visibility</button></form>`)+
        section('id',`<div class="captain-id-card"><img src="/moveroute-logo.png" alt="MoveRoute"><strong>${escape(p.name)}</strong><small>Captain ID</small><code>${escape(p.id)}</code><span>${escape(p.vehicle_no||'')}</span></div>`)+
        section('documents',Object.entries(documentNames).map(([key,name])=>p[key]?pageButton('document-'+key,name):`<p>${name} · —</p>`).join(''))+
        Object.entries(documentNames).filter(([key])=>p[key]).map(([key,name])=>appPage('document-'+key,name,
          `<img class="mr-document-preview" data-doc-src="/api/picker-document?id=${encodeURIComponent(p.id)}&amp;kind=${key}" alt="${name}">`)).join('')+
        section('language',`<form data-profile-action="language"><label>${t.language}<select name="language"><option value="en" ${language==='en'?'selected':''}>English</option><option value="hi" ${language==='hi'?'selected':''}>हिन्दी</option></select></label><button class="button secondary">${t.apply}</button></form>`)+
        section('support',faq.map(([id,en,hi,answerEn,answerHi])=>`<details data-section="faq-${id}" ${opened.has('faq-'+id)?'open':''}><summary>${language==='hi'?hi:en}</summary><p>${language==='hi'?answerHi:answerEn}</p><form data-profile-action="feedback" data-question="${id}"><span>${t.helpful}</span><button class="button secondary" value="yes" aria-pressed="${feedback[id]===true}">👍 ${t.yes}</button><button class="button secondary" value="no" aria-pressed="${feedback[id]===false}">👎 ${t.no}</button></form></details>`).join(''))
        :menus.slice(2).map(key=>section(key,'<p role="status">Profile details temporarily unavailable.</p><button type="button" class="button secondary" data-wallet-retry>Try again</button>')).join(''))+
        '<p class="form-error" data-profile-message role="status"></p>';
      syncPages();
    }catch(error){if(current===sequence)host.textContent=error.message;}
  };
  host.addEventListener('click',async event=>{
    if(event.target.closest('[data-wallet-retry]')){void refresh();return;}
    const button=event.target.closest('[data-wallet-pay],[data-wallet-pass]');
    if(!button||button.disabled||paymentInProgress)return;
    const purpose=button.dataset.walletPay||button.dataset.walletPass;
    if(button.dataset.walletPass&&!window.confirm(`Activate this 24-hour pass for ${money(Number(button.dataset.passPrice))}? The amount is deducted from your balance. Any shortfall becomes dues.`))return;
    paymentInProgress=true;
    button.disabled=true;
    updateWalletMessage('');
    try{
      const result=button.dataset.walletPay?await openRazorpay(purpose):await api('/api/captain-pass-balance',{purpose});
      if(result.cancelled)return;
      if(result.failed){updateWalletMessage('Payment failed. You can retry.');return;}
      if(button.dataset.walletPass){
        const title=purpose==='daily_pass'?'Ride Pass':'Parcel Pass';
        updateWalletMessage(`${title} active · ${money(result.debitedPaise)} deducted. ${balanceLabel(result.balancePaise)} ${signedMoney(result.balancePaise)}.`);
      }else{
        updateWalletMessage(result.paid===false?'Payment is being confirmed. Check again shortly.':purpose==='commission_due'?'Online payment confirmed.':(purpose==='daily_pass'?'Ride Pass':'Parcel Pass')+' active · Online payment confirmed.');
      }
      await refresh();
      window.dispatchEvent(new Event('moveroute:captain-dues-changed'));
      host.querySelector('dialog[open] [data-wallet-message]')?.scrollIntoView({block:'nearest'});
    }catch(error){
      updateWalletMessage(error.message);
    }finally{
      paymentInProgress=false;
      if(button.isConnected)button.disabled=false;
    }
  });
  host.addEventListener('submit',async event=>{
    const form=event.target.closest('[data-profile-action]');
    if(!form)return;
    event.preventDefault();
    const button=event.submitter;
    if(button)button.disabled=true;
    try{
      await api('/api/captain-profile',{action:form.dataset.profileAction,language:form.elements.language?.value,questionId:form.dataset.question,enabled:form.elements.sharePhoto?.checked,helpful:button?.value==='yes'});
      await refresh();
    }catch(error){
      const status=document.createElement('p');
      status.setAttribute('role','alert');
      status.textContent=error.message;
      form.append(status);
    }
    finally{if(button?.isConnected)button.disabled=false;}
  });
  bindCaptainCashout(host,refresh);
  return {refresh,bindPages(sync){syncPages=sync;}};
}

export function mountAdminAccounts(host){
  const refresh=async()=>{
    try{
      const {accounts}=await api('/api/admin-accounts');
      host.innerHTML=`<h2>Accounts</h2><p class="form-error" data-account-message role="status"></p><div class="admin-account-grid">${accounts.map(a=>{
        const paused=future(a.suspended_until),id=escape(a.id),active=a.status==='active';
        const deletion=a.deletion_requested_at?`<p>Deletion requested · ${date(a.deletion_requested_at)}</p>`:'';
        const captainDeletion=a.role==='picker'&&deletion?`<button type="button" class="button secondary" data-admin-account="delete-captain" data-id="${id}">Process Captain deletion</button>`:'';
        return `<article class="card"><strong>${escape(a.name)}</strong><p>${a.role==='picker'?'Captain':'Customer'} · ${escape(a.phone)} · ${escape(a.email)}</p>${deletion}${captainDeletion}<small>${paused?'Inactive until '+date(a.suspended_until):escape(a.status)}</small>${a.role==='customer'?`<button type="button" class="button secondary" data-admin-account="delete-customer" data-id="${id}">Delete customer</button>`:
          active?`<form data-admin-account="suspend" data-id="${id}"><label>Deactivate for <input name="duration" type="number" value="1" min="1" max="525600" required></label><label><span class="sr-only">Duration unit</span><select name="unit"><option value="60">Hours</option><option value="1440">Days</option><option value="1">Minutes</option></select></label><button class="button secondary">Deactivate</button></form>
          ${paused?`<button type="button" class="button secondary" data-admin-account="activate" data-id="${id}">Reactivate now</button>`:''}
          `:''}</article>`;
      }).join('')||'<p>No accounts.</p>'}</div>`;
    }catch(error){host.textContent=error.message;}
  };
  async function change(target,minutes){
    const {adminAccount:action,id}=target.dataset;
    const deleting=['delete-customer','delete-captain'].includes(action);
    const confirmId=deleting?window.prompt('Close this account, revoke sign-in and remove its profile data. Booking and payment records are retained. Type the account ID to confirm:',id):null;
    if(deleting&&confirmId!==id)return;
    try{await api('/api/admin-manage',{action,id,minutes,confirmId});await refresh();}
    catch(error){host.querySelector('[data-account-message]').textContent=error.message;}
  }
  host.addEventListener('click',event=>{
    const button=event.target.closest('button[data-admin-account]');
    if(button)void change(button);
  });
  host.addEventListener('submit',event=>{
    const form=event.target.closest('form[data-admin-account]');
    if(!form)return;
    event.preventDefault();
    void change(form,Number(form.elements.duration.value)*Number(form.elements.unit.value));
  });
  return {refresh};
}
