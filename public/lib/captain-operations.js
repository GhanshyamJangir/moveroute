import {api,escape} from '/lib/ui.js';

const date=value=>value?new Date(value).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'}):'—';
const future=value=>new Date(value).getTime()>Date.now();
const documentNames={vehicleRc:'Vehicle RC',drivingLicense:'Driving licence',aadhaarFront:'Aadhaar front',aadhaarBack:'Aadhaar back'};
const faq=[
  ['go-online','How do I go online?','Online kaise jaaun?','Allow location access and renew your live photo if it has expired. Then switch to Online.','Location permission dein aur zarurat ho to live photo renew karein. Phir Online switch karein.'],
  ['decline','Can I decline an offer?','Offer decline kar sakta hoon?','Tap Decline on the offer to let MoveRoute look for another Captain.','Offer par Decline tap karein. MoveRoute doosre Captain ko dhoondhega.'],
  ['otp','Where do I get the pickup OTP?','Pickup OTP kahan milega?','Ask the customer for the pickup code when you reach the pickup location.','Pickup location par pahunchne ke baad customer se OTP lein.'],
  ['payment','How do I record payment?','Payment kaise record karun?','Complete the ride, select Cash or UPI, and confirm after payment is received.','Ride complete karke Cash ya UPI chunein. Payment milne ke baad confirm karein.'],
  ['gps','Why is my location missing?','Meri location kyun nahi dikh rahi?','Keep the app open, stay online, and allow precise location in your phone settings.','App khuli rakhein, Online rahein aur phone settings mein precise location allow karein.'],
  ['pass','How does the Daily Drive Pass work?','Daily Drive Pass kaise kaam karta hai?','Request a pass from Profile. Once Admin activates it, it stays valid for 24 hours.','Profile se pass request karein. Admin activate kare to pass 24 ghante valid rahega.']
];
const copy={
  en:{performance:'Performance',profile:'Profile information',id:'MoveRoute ID card',documents:'Documents',language:'Language',support:'Support',pass:'Daily Drive Pass',request:'Request daily pass',pending:'Requested',inactive:'No active pass',until:'Valid until',yes:'Yes',no:'No',helpful:'Was it helpful?',rides:'Completed rides',parcels:'Delivered parcels',rating:'Rating',apply:'Save language'},
  hi:{performance:'काम का रिकॉर्ड',profile:'प्रोफ़ाइल जानकारी',id:'MoveRoute पहचान पत्र',documents:'दस्तावेज़',language:'भाषा',support:'सहायता',pass:'डेली ड्राइव पास',request:'डेली पास माँगें',pending:'अनुरोध भेजा गया',inactive:'कोई चालू पास नहीं',until:'वैधता',yes:'हाँ',no:'नहीं',helpful:'क्या यह मददगार था?',rides:'पूरी हुई राइड',parcels:'डिलीवर हुए पार्सल',rating:'रेटिंग',apply:'भाषा सहेजें'}
};

export function mountCaptainProfile(host){
  let sequence=0;
  const refresh=async()=>{
    const current=++sequence;
    try{
      const {profile:p,stats,feedback}=await api('/api/captain-profile');
      if(current!==sequence)return;
      const language=p.profile_language==='hi'?'hi':'en',t=copy[language];
      const opened=new Set([...host.querySelectorAll('details[open]')].map(node=>node.dataset.section));
      const section=(key,body)=>`<details data-section="${key}" ${opened.has(key)?'open':''}><summary>${t[key]}</summary><div>${body}</div></details>`;
      const passActive=future(p.drive_pass_until);
      host.innerHTML=section('performance',`<dl><dt>${t.rides}</dt><dd>${stats.rides}</dd><dt>${t.parcels}</dt><dd>${stats.parcels}</dd><dt>${t.rating}</dt><dd>${escape(stats.rating??'—')}</dd></dl>`)+
        section('profile',`<strong>${escape(p.name)}</strong><p>${escape(p.email)} · ${escape(p.phone)}</p><p>${escape(p.city)} · ${escape(p.vehicle_no)}</p>`)+
        section('id',`<div class="captain-id-card"><img src="/moveroute-logo.png" alt="MoveRoute"><strong>${escape(p.name)}</strong><small>Captain ID</small><code>${escape(p.id)}</code><span>${escape(p.vehicle_no||'')}</span></div>`)+
        section('documents',Object.entries(documentNames).map(([key,name])=>p[key]?`<a class="button secondary" href="/api/picker-document?id=${encodeURIComponent(p.id)}&amp;kind=${key}" target="_blank" rel="noopener">${name}</a>`:`<p>${name} · —</p>`).join(''))+
        section('language',`<form data-profile-action="language"><label>${t.language}<select name="language"><option value="en" ${language==='en'?'selected':''}>English</option><option value="hi" ${language==='hi'?'selected':''}>हिन्दी</option></select></label><button class="button secondary">${t.apply}</button></form>`)+
        section('pass',`<p>${passActive?t.until+' '+date(p.drive_pass_until):p.drive_pass_requested_at?t.pending:t.inactive}</p>${!passActive&&!p.drive_pass_requested_at?`<form data-profile-action="request-pass"><button class="button primary">${t.request}</button></form>`:''}`)+
        section('support',faq.map(([id,en,hi,answerEn,answerHi])=>`<details data-section="faq-${id}" ${opened.has('faq-'+id)?'open':''}><summary>${language==='hi'?hi:en}</summary><p>${language==='hi'?answerHi:answerEn}</p><form data-profile-action="feedback" data-question="${id}"><span>${t.helpful}</span><button class="button secondary" value="yes" aria-pressed="${feedback[id]===true}">👍 ${t.yes}</button><button class="button secondary" value="no" aria-pressed="${feedback[id]===false}">👎 ${t.no}</button></form></details>`).join(''))+
        '<p class="form-error" data-profile-message role="status"></p>';
    }catch(error){if(current===sequence)host.textContent=error.message;}
  };
  host.addEventListener('submit',async event=>{
    const form=event.target.closest('[data-profile-action]');
    if(!form)return;
    event.preventDefault();
    const button=event.submitter;
    if(button)button.disabled=true;
    try{
      await api('/api/captain-profile',{action:form.dataset.profileAction,language:form.elements.language?.value,questionId:form.dataset.question,helpful:button?.value==='yes'});
      await refresh();
    }catch(error){host.querySelector('[data-profile-message]').textContent=error.message;}
    finally{if(button?.isConnected)button.disabled=false;}
  });
  return {refresh};
}

export function mountAdminAccounts(host){
  const refresh=async()=>{
    try{
      const {accounts}=await api('/api/admin-accounts');
      host.innerHTML=`<h2>Accounts</h2><p class="form-error" data-account-message role="status"></p><div class="admin-account-grid">${accounts.map(a=>{
        const paused=future(a.suspended_until),id=escape(a.id),active=a.status==='active';
        return `<article class="card"><strong>${escape(a.name)}</strong><p>${a.role==='picker'?'Captain':'Customer'} · ${escape(a.phone)} · ${escape(a.email)}</p><small>${paused?'Inactive until '+date(a.suspended_until):escape(a.status)}</small>${a.role==='customer'?`<button type="button" class="button secondary" data-admin-account="delete-customer" data-id="${id}">Delete customer</button>`:
          active?`<form data-admin-account="suspend" data-id="${id}"><label>Deactivate for <input name="duration" type="number" value="1" min="1" max="525600" required></label><label><span class="sr-only">Duration unit</span><select name="unit"><option value="60">Hours</option><option value="1440">Days</option><option value="1">Minutes</option></select></label><button class="button secondary">Deactivate</button></form>
          ${paused?`<button type="button" class="button secondary" data-admin-account="activate" data-id="${id}">Reactivate now</button>`:''}
          <small>${future(a.drive_pass_until)?'Daily pass expires '+date(a.drive_pass_until):a.drive_pass_requested_at?'Daily pass requested':'No active daily pass'}</small>
          <button type="button" class="button secondary" data-admin-account="grant-pass" data-id="${id}">Activate 24-hour pass</button>`:''}</article>`;
      }).join('')||'<p>No accounts.</p>'}</div>`;
    }catch(error){host.textContent=error.message;}
  };
  async function change(target,minutes){
    const {adminAccount:action,id}=target.dataset;
    const confirmId=action==='delete-customer'?window.prompt('Delete this customer and revoke sign-in. Booking history will be retained. Type this account ID to confirm:',id):null;
    if(action==='delete-customer'&&confirmId!==id)return;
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
