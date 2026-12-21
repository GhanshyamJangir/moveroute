import {monitor} from '/lib/bike-live.js';
import {showCash} from '/lib/bike-finance.js';
import {captainTripEarningsPaise,rideFullyPaid} from '/lib/ride-trip-fare.js';
import {captainDuesMessage} from '/lib/captain-dues.js';
import {mountAdminPayouts} from '/lib/captain-payouts.js';
import {appPage,mountAppPages,pageButton} from '/lib/app-pages.js';
import {mountCaptainLocation,configureCaptainLocationConsent,hasCaptainLocationConsent,confirmCaptainLocationSharing} from '/lib/captain-location.js';
import {canHandleMoves} from '/lib/move-eligibility.js';
import {mountAdminAccounts,mountCaptainProfile} from '/lib/captain-operations.js';
import {mountAppExperience} from '/lib/app-experience.js';
import {mountCaptainUpiProfile} from '/lib/captain-upi.js';
import {getCaptainPhotoStatus,requireCaptainPhoto} from '/lib/captain-live-photo.js';
import {steps} from "/rates.js";
import {mountAuth} from "/lib/account.js";
import {mountParcelPanel} from "/lib/parcel.js";
import {mountRides} from "/lib/rides.js";
import {badge,escape,showDate,rupee,input,options,renderShell,api,handleSubmit} from "/lib/ui.js";
const sections = [
  {name:"Overview",filter:()=>true},
  {name:"Enquiries",filter:j=>j.status===steps[0]},
  {name:"Surveys",filter:j=>j.status===steps[1]},
  {name:"Quotations",filter:j=>[steps[2],steps[3]].includes(j.status)},
  {name:"Moves",filter:j=>steps.indexOf(j.status)>=3},
  {name:"Pickers",filter:()=>false},
  {name:"Parcels",filter:()=>false},
  {name:"Rides",filter:()=>false},
  {name:"Accounts",filter:()=>false},
  {name:"Payouts",filter:()=>false}
];
function jobSummary(job, admin) {
  return '<div class="job-info"><p><strong>Move date</strong> '+showDate(job.move_date)+'</p><p><strong>Home size</strong> '+escape(job.home_size)+'</p>'+
    (admin ? '<p><strong>Survey</strong> '+escape(job.survey_type)+' · '+showDate(job.survey_date)+' · '+escape(job.survey_slot)+' IST</p>'+
      (job.estimate_low!=null?'<p><strong>Estimate</strong> '+rupee(job.estimate_low)+' – '+rupee(job.estimate_high)+'</p>':'')+
      (job.quote!=null?'<p><strong>Quotation</strong> '+rupee(job.quote)+'</p>':'')+
      '<p><strong>Picker</strong> '+escape(job.picker_name||"Unassigned")+'</p>':'')+
    '<p><strong>Booking ID</strong> '+escape(job.id)+'</p></div>';
}
function jobActions(job, admin, pickers) {
  const i=steps.indexOf(job.status);
  let controls="";
  if(admin && i>=3 && i<6) {
    controls+='<form class="job-form" data-job="'+escape(job.id)+'" data-version="'+job.version+'" data-action="assign">'+
      '<label>Assign picker<select name="picker" required><option value="">Choose picker</option>'+pickers.filter(p=>p.status==="active"&&canHandleMoves(p.vehicle_type)).map(p=>'<option value="'+escape(p.id)+'"'+(job.picker===p.id?' selected':'')+'>'+escape(p.name)+' ('+escape(p.vehicle_type||'vehicle pending')+')</option>').join('')+'</select></label>'+
      '<button class="button secondary" type="submit">Save Assignment</button></form>';
  }
  if(i<6 && (admin ? i<3 || job.picker : i>=3)) {
    controls+='<form class="job-form" data-job="'+escape(job.id)+'" data-version="'+job.version+'" data-action="advance">'+
      (i===1?input("quote","Quotation amount (₹)",'type="number" min="1" max="10000000" required'):'')+
      '<button class="button primary" type="submit">'+["Confirm Survey","Share Quotation","Confirm Move","Mark Picked Up","Mark In Transit","Mark Delivered"][i]+'</button></form>';
  }
  return controls;
}
export function renderStaff(role) {
  const admin=role==="admin";
  renderShell('<section class="wrap page panel-page'+(admin?'':' captain-app mr-redesign')+'">'+
    '<div class="panel-title'+(admin?'':' app-header')+'" id="staff-title" hidden>'+(admin?'<h1>Dashboard</h1><button class="button secondary" id="staff-logout" type="button">Sign out</button>':'<div class="captain-status-head mr-app-heading"><h1 class="captain-heading"><img class="mr-header-logo" src="/moveroute-logo.png" alt="MoveRoute Captain"></h1><button type="button" class="captain-online-toggle" id="captain-online-toggle" role="switch" aria-label="Accept ride requests" aria-checked="false"><span class="captain-online-label">Offline</span><span class="captain-online-dot" aria-hidden="true"></span></button><button type="button" class="mr-header-button captain-notifications" aria-label="Notifications"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9m-8 12a2 2 0 0 0 4 0"/></svg></button></div>')+'</div>'+
    (admin?'<nav class="panel-nav" id="staff-nav" aria-label="Admin sections" hidden>'+sections.map((s,i)=>![5,6,7,8,9].includes(i)?'':'<button type="button" data-section="'+i+'" aria-current="'+(i===9?'page':'false')+'">'+({5:'Captain KYC',6:'Live & support',7:'Rides & fare',8:'Accounts',9:'Dashboard & cash'}[i])+'</button>').join("")+'</nav>':'')+
    (admin?'':'<section class="captain-earnings-strip" id="captain-earnings-strip" hidden aria-label="Captain earnings"><div><small>Today’s earnings</small><strong id="captain-earnings-total">—</strong></div></section>')+
    '<p class="form-error" id="panel-notice" role="alert"></p>'+
    (admin?'':'<section id="captain-photo-renewal" class="captain-photo-renewal" hidden><div><strong>Captain verification</strong><p>Take a new photo every 24 hours to go online.</p></div><button type="button" class="button primary">Renew live photo</button></section>')+
    '<div id="staff-content"><p role="status">Loading…</p></div><div id="staff-parcels" hidden></div><div id="staff-rides" hidden></div><div id="staff-accounts" hidden></div><div id="staff-payouts" hidden></div>'+
    (admin?'':'<section class="card captain-profile" id="captain-profile" hidden><div class="mr-profile-identity"><div class="profile-avatar" id="captain-initial" aria-hidden="true"></div><div><h2 id="captain-name">Captain</h2><p id="captain-profile-phone"></p></div></div><section class="mr-profile-section"><h3>Vehicle details</h3><p id="captain-profile-vehicle"></p></section>'+pageButton('verification','Captain verification')+appPage('verification','Captain verification','<button class="button primary" type="button" id="profile-photo-renewal">Renew live photo</button>')+'<div id="captain-profile-menu"></div><p data-captain-legal><a href="/privacy" data-app-open="privacy">Privacy policy</a> · <a href="/delete-account" data-app-open="delete-account">Delete account</a></p><button class="button secondary" id="staff-logout" type="button">Sign out</button></section>')+
    (admin?'':'<nav class="captain-bottom-nav" id="captain-nav" aria-label="Captain navigation" hidden>'+
      '<button type="button" data-captain-tab="rides" aria-current="false"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="5.5" cy="17.5" r="2.4"/><circle cx="18.5" cy="17.5" r="2.4"/><path d="M8 17.5h5l2.4-6H9.5L7.5 8H4"/><path d="M15.5 11.5l3 2.4v1.1"/></svg><span>Rides</span></button>'+
      '<button type="button" data-captain-tab="earnings" aria-current="false"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 7.5 12 3l9 4.5v9L12 21l-9-4.5z"/><path d="M3 7.5 12 12l9-4.5M12 12v9"/></svg><span>Earnings</span></button>'+
      '<button type="button" data-captain-tab="moving" hidden aria-current="false"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 7h12v10H2zM14 10h4l4 4v3h-8z"/><circle cx="6" cy="18" r="2"/><circle cx="18" cy="18" r="2"/></svg><span>Moves</span></button>'+
      '<button type="button" data-captain-tab="profile" aria-current="false"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="8" r="3.7"/><path d="M4.5 20c.2-3.8 3.2-6 7.5-6s7.3 2.2 7.5 6"/></svg><span>Profile</span></button></nav>')+'</section>');
  const content=document.querySelector("#staff-content");
  const panel=content.closest(".panel-page");
  const notice=document.querySelector("#panel-notice");
  /* ADMIN_USER_COUNTS */
  if(admin){
    const counter=document.createElement('div');counter.className='admin-user-counts';
    counter.setAttribute('aria-label','Registered app accounts');
    document.querySelector('#staff-nav')?.before(counter);
    async function updateAccountCounts(){
      if(!counter.isConnected)return;
      try{
        const res=await fetch('/api/admin-account-counts',{cache:'no-store'});
        if(!res.ok)return;
        const data=await res.json();
        const items=[['Customers',data.customers],['Captains',data.captains],['Approved',data.approved_captains],['Pending',data.pending_captains]];
        counter.replaceChildren(...items.map(([label,value])=>{
          const card=document.createElement('div'),num=document.createElement('strong'),description=document.createElement('small');
          num.textContent=String(value??0);description.textContent=label;card.append(num,description);return card;
        }));
      }catch{}
    }
    updateAccountCounts();
    const interval=setInterval(updateAccountCounts,60000);
    window.addEventListener('pagehide',()=>clearInterval(interval),{once:true});
  }
  const title=document.querySelector("#staff-title");
  const nav=document.querySelector("#staff-nav");
  const logout=document.querySelector("#staff-logout");
  const parcelRoot=document.querySelector("#staff-parcels");
  const ridesRoot=document.querySelector("#staff-rides");
  const captainNav=document.querySelector("#captain-nav");
  const movesButton=captainNav?.querySelector('[data-captain-tab="moving"]');
  const profileRoot=document.querySelector('#captain-profile');
  const accountsRoot=document.querySelector('#staff-accounts');
  const accountsPanel=admin?mountAdminAccounts(accountsRoot):null;
  const payoutsRoot=document.querySelector('#staff-payouts');
  const payoutsPanel=null;
  const hidePayouts=()=>{payoutsRoot.hidden=true;payoutsPanel?.clear();};
  const captainProfile=profileRoot?mountCaptainProfile(profileRoot.querySelector('#captain-profile-menu')):null;
  const earningsStrip=document.querySelector('#captain-earnings-strip');
  if(!admin){
    const notifications=document.createElement('dialog');
    notifications.className='mr-notifications';
    notifications.setAttribute('aria-labelledby','captain-notifications-title');
    notifications.innerHTML='<div class="section-title"><h2 id="captain-notifications-title">Notifications</h2><form method="dialog"><button class="button secondary">Close</button></form></div><div class="mr-notifications-list" aria-live="polite"></div>';
    panel.append(notifications);
    panel.querySelector('.captain-notifications').addEventListener('click',async()=>{
      const list=notifications.querySelector('.mr-notifications-list');
      list.textContent='Loading…';
      notifications.showModal();
      try{
        const {notifications:items}=await api('/api/app-notifications');
        list.innerHTML=items.map(item=>'<article><strong>'+escape(item.title)+'</strong><p>'+escape(item.body)+'</p></article>').join('')||'<p>No unread notifications.</p>';
      }catch(error){list.textContent=error.message;}
    });
  }
  const money=n=>new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR',minimumFractionDigits:0,maximumFractionDigits:2}).format(n);
  const localDay=date=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata',year:'numeric',month:'2-digit',day:'2-digit'}).format(date);
  async function refreshCaptainEarnings(){
    if(admin||!earningsStrip||earningsStrip.hidden||document.hidden)return;
    try{
      const data=await api('/api/ride-list');
      const today=localDay(new Date());
      const completed=(data.rides||[]).filter(r=>r.status==='completed'&&rideFullyPaid(r)&&(r.updated_at||r.paid_at)&&localDay(new Date(r.updated_at||r.paid_at))===today);
      const amount=completed.reduce((sum,r)=>sum+captainTripEarningsPaise(r)/100,0);
      earningsStrip.querySelector('#captain-earnings-total').textContent=money(amount);
    }catch{/* Preserve last confirmed result if the network temporarily drops. */}
  }
  if(!admin){
    const earningTimer=setInterval(refreshCaptainEarnings,30000);
    window.addEventListener('pagehide',()=>clearInterval(earningTimer),{once:true});
  }
  let experienceMounted=false;
  let upiProfile=null;
  const onlineToggle=document.querySelector('#captain-online-toggle');
  const photoRenewal=document.querySelector('#captain-photo-renewal');
  const photoButton=photoRenewal?.querySelector('button');
  let captainActive=false,photoTimer,photoCheck=0;
  let captainOnline=false;
  let duesPolicy=null,shownDuesWarning=null;
  const duesNotice=admin?null:document.createElement('section');
  const duesDialog=admin?null:document.createElement('dialog');
  if(duesNotice){
    duesNotice.className='captain-photo-renewal';
    duesNotice.hidden=true;
    duesNotice.innerHTML='<div><strong>Platform dues</strong><p data-dues-message></p></div><button type="button" class="button primary">View dues</button>';
    photoRenewal.before(duesNotice);
    duesDialog.className='mr-notifications captain-dues-dialog';
    duesDialog.setAttribute('aria-labelledby','captain-dues-title');
    duesDialog.innerHTML='<h2 id="captain-dues-title">Platform dues</h2><p data-dues-message></p><div class="ride-action-row"><form method="dialog"><button class="button secondary">Close</button></form><button type="button" class="button primary" data-dues-pay>View dues</button></div>';
    panel.append(duesDialog);
    for(const button of [duesNotice.querySelector('button'),duesDialog.querySelector('[data-dues-pay]')]){
      button.addEventListener('click',async()=>{
        duesDialog.close();
        selectCaptainTab('earnings');
      });
    }
  }
  function showDuesPolicy(policy,{force=false,popup=true}={}){
    duesPolicy=policy;
    if(!duesNotice)return;
    const message=captainDuesMessage(policy);
    duesNotice.hidden=!message;
    duesNotice.querySelector('[data-dues-message]').textContent=message;
    if(!message){duesDialog.close();shownDuesWarning=null;return;}
    duesDialog.querySelector('[data-dues-message]').textContent=message;
    const warning=policy.locked?'locked':policy.dueAt;
    if(popup&&!document.hidden&&!offerLocked&&!panel.querySelector('dialog[open]')&&(force||shownDuesWarning!==warning)){
      shownDuesWarning=warning;
      duesDialog.showModal();
    }
  }
  const locationStatus=admin?null:document.createElement('p');
  if(locationStatus){
    locationStatus.className='captain-location-status';
    locationStatus.hidden=true;
    locationStatus.setAttribute('role','status');
    onlineToggle.closest('.panel-title').after(locationStatus);
  }
  const captainLocation=locationStatus?mountCaptainLocation(locationStatus):null;
  window.addEventListener('moveroute:captain-availability',event=>{
    if(!admin&&captainActive)paintOnline(event.detail.online);
  });
  function checkPhoto(){
    clearTimeout(photoTimer);
    if(!captainActive)return;
    const check=++photoCheck;
    getCaptainPhotoStatus().then(state=>{
      if(!captainActive||check!==photoCheck)return;
      photoRenewal.hidden=state.verified;
      if(!state.verified&&captainOnline){
        paintOnline(false);
        window.dispatchEvent(new Event('moveroute:captain-offline'));
      }
      if(state.verified){
        const remaining=Date.parse(state.expiresAt)-Date.now();
        photoTimer=setTimeout(checkPhoto,remaining>0?Math.min(remaining+300,300000):60000);
      }
    }).catch(()=>{if(captainActive&&check===photoCheck)photoTimer=setTimeout(checkPhoto,30000);});
  }
  for(const button of [photoButton,document.querySelector('#profile-photo-renewal')].filter(Boolean)){
    button.addEventListener('click',async()=>{
      button.disabled=true;
      try{await requireCaptainPhoto(button.id==='profile-photo-renewal');notice.textContent='Live photo saved. You can go online.';checkPhoto();}
      catch(error){notice.textContent=error.message;}
      finally{button.disabled=false;}
    });
  }
  if(photoRenewal){
    window.addEventListener('focus',checkPhoto);
    window.addEventListener('pagehide',()=>clearTimeout(photoTimer),{once:true});
  }
  let presenceTimer=null;
  if(!admin){
    const syncPresence=()=>{
      if(!captainActive||document.hidden||!panel.isConnected)return;
      if(captainOnline)void api('/api/parcel-presence',{action:'heartbeat'}).catch(()=>{});
      void syncOnline();
    };
    presenceTimer=setInterval(syncPresence,30000);
    document.addEventListener('visibilitychange',syncPresence);
    window.addEventListener('moveroute:captain-dues-changed',syncPresence);
    window.addEventListener('pagehide',()=>{
      clearInterval(presenceTimer);
      document.removeEventListener('visibilitychange',syncPresence);
      window.removeEventListener('moveroute:captain-dues-changed',syncPresence);
    },{once:true});
  }
  function paintOnline(value,activeTracking=false){
    captainOnline=Boolean(value);
    captainLocation?.setOnline(captainOnline||activeTracking&&hasCaptainLocationConsent());
    if(!onlineToggle)return;
    onlineToggle.setAttribute('aria-checked',String(captainOnline));
    onlineToggle.querySelector('.captain-online-label').textContent=captainOnline?'Online':'Offline';
  }
  async function syncOnline({force=false}={}){
    if(!captainActive)return;
    try{
      const state=await api('/api/ride-list');
      if(!captainActive||!panel.isConnected)return;
      showDuesPolicy(state.captainDues,{force,popup:force||!onlineToggle.disabled});
      if(state.captainOnline&&!hasCaptainLocationConsent()){
        await api('/api/parcel-presence',{action:'online',online:false});
        paintOnline(false);
        notice.textContent='Go online to allow location sharing on this device.';
        return;
      }
      if(force||!onlineToggle.disabled||offerLocked)paintOnline(state.captainOnline,state.captainTracking);
    }catch{}
  }
  onlineToggle?.addEventListener('click',async()=>{
    if(onlineToggle.disabled||offerLocked)return;
    const online=!captainOnline;
    if(online&&duesPolicy?.locked){await syncOnline({force:true});return;}
    if(online&&!confirmCaptainLocationSharing())return;
    if(online)window.dispatchEvent(new Event('moveroute:captain-online-tap'));
    onlineToggle.disabled=true;
    try{
      if(online)await requireCaptainPhoto();
      await api('/api/parcel-presence',{action:'online',online});
      paintOnline(online);
      checkPhoto();
      notice.textContent=online?'Online':'Offline';
      if(!online)window.dispatchEvent(new Event('moveroute:captain-offline'));
    }catch(error){notice.textContent=error.message;checkPhoto();await syncOnline({force:true});}
    finally{onlineToggle.disabled=false;}
  });
  let parcelMounted=false,ridesMounted=false,offerLocked=false;
  const pages=admin?null:mountAppPages(panel);
  captainProfile?.bindPages(pages?.sync);
  function focusOffer(locked){
    if(locked===offerLocked)return;
    offerLocked=locked;
    pages?.setLocked(locked);
    if(onlineToggle)onlineToggle.disabled=locked;
    panel.querySelector('.captain-notifications').disabled=locked;
    panel.classList.toggle('mr-ride-nav-locked',locked);
    for(const button of captainNav.querySelectorAll('button'))button.disabled=locked&&button.dataset.captainTab!=='rides';
    if(locked){
      for(const dialog of panel.querySelectorAll('dialog[open]:not(.ride-offer-sheet)')){
        if(dialog.dispatchEvent(new Event('cancel',{cancelable:true})))dialog.close();
      }
      selectCaptainTab('rides');
    }
  }
  if(!admin){
    document.addEventListener('moveroute:native-back',event=>{
      if(!panel.isConnected)return;
      if(duesDialog.open){duesDialog.close();event.preventDefault();}
      else if(pages.back()||offerLocked)event.preventDefault();
    });
  }
  const viewParcel=()=>{if(admin){hidePayouts();content.hidden=ridesRoot.hidden=accountsRoot.hidden=true;parcelRoot.hidden=false;monitor(parcelRoot);return;}hidePayouts();accountsRoot.hidden=true;content.hidden=true;parcelRoot.hidden=false;ridesRoot.hidden=true;if(profileRoot)profileRoot.hidden=true;if(!parcelMounted){parcelMounted=true;mountParcelPanel(parcelRoot,role);}};
  const viewRides=()=>{hidePayouts();accountsRoot.hidden=true;content.hidden=true;parcelRoot.hidden=true;ridesRoot.hidden=false;if(profileRoot)profileRoot.hidden=true;if(!ridesMounted){ridesMounted=true;mountRides(ridesRoot,role,admin?undefined:{onRideFocus:focusOffer});}};
  const viewMoving=()=>{hidePayouts();accountsRoot.hidden=true;content.hidden=false;parcelRoot.hidden=true;ridesRoot.hidden=true;if(profileRoot)profileRoot.hidden=true;};
  const viewAccounts=()=>{
    hidePayouts();
    content.hidden=true;parcelRoot.hidden=true;ridesRoot.hidden=true;accountsRoot.hidden=false;
    void accountsPanel?.refresh();
  };
  function viewProfile(){
    hidePayouts();const loading=captainProfile?.refresh();
    content.hidden=true;parcelRoot.hidden=true;ridesRoot.hidden=true;
    if(profileRoot)profileRoot.hidden=false;
    upiProfile?.refresh();
    void api('/api/captain-vehicle').then(vehicle=>{
      document.querySelector('#captain-profile-vehicle').textContent=[vehicle.vehicleType?.replaceAll('_',' '),vehicle.vehicleNumber].filter(Boolean).join(' · ')||'No vehicle details available.';
    }).catch(()=>{document.querySelector('#captain-profile-vehicle').textContent='Vehicle details unavailable.';});
    return loading;
  }
  function selectCaptainTab(tab){
    if(offerLocked&&tab!=='rides')return;
    if(tab==='moving'&&movesButton?.hidden)return;
    earningsStrip.hidden=tab!=='rides'||!captainActive;
    if(!earningsStrip.hidden)void refreshCaptainEarnings();
    captainNav.querySelectorAll('[data-captain-tab]').forEach(button=>button.setAttribute('aria-current',button.dataset.captainTab===tab?'page':'false'));
    if(tab==='profile')return viewProfile();
    else if(tab==='earnings')viewPayouts();
    else if(tab==='rides')viewRides();
    else viewMoving();
  }
  captainNav?.addEventListener('click',event=>{
    const button=event.target.closest('[data-captain-tab]');
    if(button)selectCaptainTab(button.dataset.captainTab);
  });
  let movesTab="ongoing";
  let jobs=[],pickers=[],section=9, search="", statusFilter="", selectedId="";
  const viewPayouts=()=>{
    content.hidden=true;parcelRoot.hidden=true;ridesRoot.hidden=true;accountsRoot.hidden=true;payoutsRoot.hidden=false;
    if(profileRoot)profileRoot.hidden=true;showCash(payoutsRoot,admin);
  };
  const matching=job=>sections[section].filter(job) &&
    (!statusFilter || job.status===statusFilter) && ([job.customer,job.phone,job.pickup,job.destination,job.id].join(" ").toLowerCase().includes(search));
  function rows() {
    const visible=jobs.filter(matching).filter(j=>admin||(movesTab==='completed'?j.status===steps[6]:movesTab==='upcoming'?steps.indexOf(j.status)<4:steps.indexOf(j.status)>=4&&j.status!==steps[6]));
    const list=document.querySelector("#job-list");
    if(admin && sections[section].name==="Pickers"){
      const matches=pickers.filter(p=>[p.name,p.phone,p.vehicle_type,p.vehicle_no,p.city,p.status].join(' ').toLowerCase().includes(search.toLowerCase()));
      list.innerHTML=matches.length?'<div class="table-wrap panel-table"><table role="table" aria-label="Registered captains"><thead role="rowgroup"><tr role="row"><th scope="col">Captain</th><th scope="col">Service city</th><th scope="col">Vehicle / Aadhaar</th><th scope="col">Documents</th><th scope="col">Status</th><th scope="col">Action</th></tr></thead><tbody role="rowgroup">'+
        matches.map(p=>'<tr role="row"><td role="cell" class="row-heading"><strong>'+escape(p.name)+'</strong><small>'+escape(p.email)+'</small><small>'+escape(p.phone)+'</small></td><td role="cell" data-label="City">'+escape(p.city)+'</td><td role="cell" data-label="Details">'+escape(p.vehicle_type||'')+' · '+escape(p.vehicle_no||"—")+'<small>Aadhaar: '+escape(p.aadhaar_no||"Not provided")+'</small></td><td role="cell" data-label="Documents">'+(p.documents_complete?['aadhaarFront','aadhaarBack','vehicleRc','drivingLicense','livePhoto',...(p.insured?['insurance']:[])].map((kind,i)=>'<a class="picker-doc-link" target="_blank" rel="noopener" href="/api/picker-document?id='+encodeURIComponent(p.id)+'&kind='+kind+'">'+['Aadhaar front','Aadhaar back','Vehicle RC','Driving licence','Live photo','Insurance'][i]+'</a>').join(''):'<span>Documents missing</span>')+'</td><td role="cell" data-label="Status">'+escape(p.status)+'</td><td role="cell" class="row-action">'+
        (p.status==="pending"&&p.documents_complete&&p.insured&&['bike','auto'].includes(p.vehicle_type)?'<form class="approve-picker" data-id="'+escape(p.id)+'"><button class="button primary" type="submit">Approve captain</button></form>':'<span class="desktop-only">—</span>')+'</td></tr>').join("")+'</tbody></table></div>':'<div class="empty">No captains registered.</div>';
      return;
    }
    if(!visible.length) {
      list.innerHTML='<div class="empty">'+(admin?'No matching moves.':'No assigned moves.')+'</div>';
      return;
    }
    if (admin) {
      const selected=visible.find(j=>j.id===selectedId);
      list.innerHTML='<div class="table-wrap panel-table"><table role="table" aria-label="Moves"><thead role="rowgroup"><tr role="row"><th scope="col">Customer</th><th scope="col">Route</th><th scope="col">Move date</th><th scope="col">Status</th><th scope="col">Captain</th><th scope="col">Action</th></tr></thead><tbody role="rowgroup">'+
        visible.map(j=>'<tr role="row"><td role="cell" class="row-heading"><strong>'+escape(j.customer)+'</strong><small>'+escape(j.phone)+'</small></td><td role="cell" class="row-route">'+escape(j.pickup)+' to '+escape(j.destination)+'</td><td role="cell" data-label="Move date">'+showDate(j.move_date)+'</td><td role="cell" data-label="Status">'+badge(j.status)+'</td><td role="cell" data-label="Picker">'+escape(j.picker_name||"Unassigned")+'</td><td role="cell" class="row-action"><button type="button" data-view="'+escape(j.id)+'" class="button secondary" aria-label="Manage move for '+escape(j.customer)+'">Manage</button></td></tr>').join("")+
        '</tbody></table></div>'+(selected?'<article class="card job-detail" id="job-detail"><div class="section-title"><h2>'+escape(selected.customer)+'</h2>'+badge(selected.status)+'</div>'+jobSummary(selected,true)+jobActions(selected,true,pickers)+'</article>':'');
    } else {
      list.innerHTML='<div class="panel-cards">'+visible.map(j=>'<article class="card job-detail"><div class="section-title"><h2>'+escape(j.pickup)+' to '+escape(j.destination)+'</h2>'+badge(j.status)+'</div><p class="picker-contact">'+escape(j.customer)+' <a href="tel:+91'+escape(j.phone)+'" class="text-link">'+escape(j.phone)+'</a></p>'+ '<details class="captain-move-detail"><summary>View job</summary>'+jobSummary(j,false)+jobActions(j,false)+'</details></article>').join("")+'</div>';
    }
  }
  function showJobs() {
    if(admin){
      content.innerHTML='<div class="mr-filters"><label>Search captains<input id="job-search" type="search" placeholder="Name, phone, vehicle or status"></label><button id="refresh-jobs" class="button secondary">Refresh</button></div><div id="job-list"></div>';
      const searchBox=content.querySelector('#job-search');searchBox.value=search;
      searchBox.oninput=()=>{search=searchBox.value;rows()};
      content.querySelector('#refresh-jobs').onclick=()=>refresh().catch(e=>notice.textContent=e.message);
      if(section===5)rows();
      return;
    }
    const metrics=[
      ["Total enquiries",jobs.length],
      ["Survey scheduled",jobs.filter(j=>j.status===steps[1]).length],
      ["Quotations shared",jobs.filter(j=>j.quote!==null).length],
      ["Active moves",jobs.filter(j=>steps.indexOf(j.status)>=3 && j.status!==steps[6]).length]
    ];
    content.innerHTML=(admin?'<div class="metrics">'+metrics.map(([name,value])=>'<article class="card"><strong>'+value+'</strong><span>'+name+'</span></article>').join("")+'</div><div class="filters"><label>Search<input type="search" id="job-search" placeholder="Name, route or booking ID"></label><label>Status<select id="job-filter"><option value="">All statuses</option>'+options(steps,statusFilter)+'</select></label><button class="button secondary" id="refresh-jobs" type="button">Refresh</button></div>':
      '<nav class="captain-moves-tabs" aria-label="Move status">'+['ongoing','upcoming','completed'].map(tab=>'<button type="button" data-moves-tab="'+tab+'" aria-pressed="'+(movesTab===tab)+'">'+tab.charAt(0).toUpperCase()+tab.slice(1)+'</button>').join('')+'</nav>')+'<div id="job-list" class="captain-list"></div>';
    if(admin){
      const box=document.querySelector("#job-search");
      box.value=search;
      box.addEventListener("input",()=>{search=box.value.trim().toLowerCase();rows();});
      document.querySelector("#job-filter").addEventListener("change",e=>{statusFilter=e.target.value;rows();});
    }
    document.querySelector("#refresh-jobs")?.addEventListener("click",()=>refresh().catch(error=>{notice.textContent=error.message;}));
    rows();
  }
  function login() {
    paintOnline(false);
    if(!admin){configureCaptainLocationConsent(null);focusOffer(false);}
    captainActive=false;
    showDuesPolicy(null);
    clearTimeout(photoTimer);
    if(photoRenewal)photoRenewal.hidden=true;
    hidePayouts();accountsRoot.hidden=true;ridesRoot.hidden=true;title.hidden=true;
    if(earningsStrip)earningsStrip.hidden=true;
    if(nav)nav.hidden=true;
    if(captainNav)captainNav.hidden=true;
    parcelRoot.hidden=true;content.hidden=false;
    if(profileRoot)profileRoot.hidden=true;
    panel.classList.add("panel-auth-page");
    content.classList.add("panel-auth");
    mountAuth(content,role,refresh);
  }
  let captainAccountStatus;
  async function refresh() {
    const {user}=await api("/api/session");
    notice.textContent="";
    if(user?.role!==role) {login();return;}
    panel.classList.remove("panel-auth-page");
    content.classList.remove("panel-auth");
    title.hidden=false;
    if(earningsStrip){earningsStrip.hidden=user.status!=="active";if(!earningsStrip.hidden)void refreshCaptainEarnings();}
    if(onlineToggle)onlineToggle.hidden=user.status!=="active";
    captainAccountStatus=user.status;
    if(!admin)configureCaptainLocationConsent(user.id);
    if(!admin&&user.status==='suspended'){
      captainActive=false;
      showDuesPolicy(null);
      paintOnline(false);
      checkPhoto();
      if(photoRenewal)photoRenewal.hidden=true;
      if(captainNav)captainNav.hidden=true;
      viewMoving();
      window.dispatchEvent(new Event('moveroute:captain-offline'));
      content.innerHTML='<article class="card entry-card"><h2>Captain account temporarily inactive</h2><p>Access returns when the deactivation ends.</p><p><a href="/delete-account">Delete account</a></p><button type="button" class="button secondary">Check status</button></article>';
      content.querySelector('button').addEventListener('click',()=>refresh().catch(error=>{notice.textContent=error.message;}));
      return;
    }
    if(!admin&&user.needsInsurance){
      const target=user.status==='pending'?content:profileRoot;
      target.querySelector('[data-insurance]')?.remove();
      const upload=document.createElement('form');upload.dataset.insurance='';upload.className='card';
      upload.innerHTML='<label>Vehicle insurance · JPG or PNG under 1 MB<input required type="file" name="insurance" accept="image/jpeg,image/png"></label><p>Submitting will pause new rides until approval.</p><button class="button primary">Submit for review</button><p role="alert"></p>';
      upload.onsubmit=async e=>{
        e.preventDefault();e.submitter.disabled=true;
        try{const res=await fetch('/api/add-insurance',{method:'POST',body:new FormData(upload)});if(!res.ok)throw Error((await res.json()).error);location.reload()}
        catch(error){upload.querySelector('[role=alert]').textContent=error.message;e.submitter.disabled=false}
      };
      target.prepend(upload);
      if(user.status==='pending'){captainNav.hidden=true;content.hidden=false;content.replaceChildren(upload);return;}
    }
    if(user.status==="pending"){
      if(nav)nav.hidden=true;
      content.innerHTML='<article class="card entry-card compact-pending"><h2>Approval pending</h2><p>Your account is under review.</p><p><a href="/privacy">Privacy policy</a> · <a href="/delete-account">Delete account</a></p><button type="button" class="button secondary">Check approval</button></article>';
      content.querySelector("button").addEventListener("click",()=>refresh().catch(error=>{notice.textContent=error.message;}));
      return;
    }
    const data=await api("/api/jobs");
    jobs=data.jobs;
    pickers=data.pickers||[];
    if(!admin){document.querySelector('#captain-name').textContent=user.name||'Captain';
      document.querySelector('#captain-initial').textContent=(user.name||'C').trim().charAt(0).toUpperCase();
      document.querySelector('#captain-profile-phone').textContent=user.phone||'';
      captainActive=user.status==='active';await syncOnline();checkPhoto();
      if(!experienceMounted){experienceMounted=true;mountAppExperience('picker',profileRoot);
        profileRoot.append(profileRoot.querySelector('[data-captain-legal]'));}}
    if(nav)nav.hidden=false;
    if(movesButton)movesButton.hidden=true;
    if(captainNav)captainNav.hidden=false;
    showJobs();
    if(admin&&section===6)viewParcel();
    if(admin&&section===7)viewRides();
    if(admin&&section===8)viewAccounts();
    if(admin&&section===9)viewPayouts();
    if(!admin){
      captainNav.querySelector('[data-captain-tab="rides"]')?.click();
      window.dispatchEvent(new Event('moveroute:panel-ready'));
    }
  }
  // Silent moves polling. Do not call the top-level refresh() here: it recreates
  // the entire Captain page and forces the Rides tab again.
  let movesFingerprint='';
  const silentMovesPoll=async()=>{
    if(admin&&section!==5)return;
    if(document.hidden||!content.isConnected||content.hidden||!document.querySelector('#job-list'))return;
    if(content.querySelector(".captain-move-detail[open]")||(content.contains(document.activeElement)&&document.activeElement?.matches('input,textarea,select,button')))return;
    try{
      const result=await api('/api/jobs');
      const fingerprint=JSON.stringify([result.jobs,result.pickers]);
      if(fingerprint===movesFingerprint)return;
      movesFingerprint=fingerprint;
      jobs=result.jobs||[];pickers=result.pickers||[];
      // Repaint only the Moves list, preserving filters, active panel and scroll.
      rows();
      const count=content.querySelector('.picker-banner > span');
      if(count)count.textContent=jobs.length+' '+(jobs.length===1?'move':'moves');
    }catch{/* Preserve the last working view if the network is unavailable. */}
  };
  if(!admin){
    const movesPollTimer=setInterval(silentMovesPoll,15000);
    const accountStatusTimer=setInterval(async()=>{
      if(document.hidden||!captainAccountStatus||!panel.isConnected)return;
      try{const {user}=await api('/api/session');if(user?.status!==captainAccountStatus)await refresh();}catch{}
    },30000);
    window.addEventListener('pagehide',()=>clearInterval(accountStatusTimer),{once:true});
    window.addEventListener('pagehide',()=>clearInterval(movesPollTimer),{once:true});
  }
  logout.addEventListener("click",async()=>{
    logout.disabled=true;
    try{await api("/api/logout",{});login();}
    catch(error){notice.textContent=error.message;}
    finally{logout.disabled=false;}
  });
  nav?.addEventListener("click",e=>{
    const button=e.target.closest("button[data-section]");
    if(!button)return;
    section=Number(button.dataset.section);
    if(section===6)viewParcel();else if(section===7)viewRides();else if(section===8)viewAccounts();else if(section===9)viewPayouts();else viewMoving();
    document.querySelectorAll("#staff-nav button").forEach(b=>b.setAttribute("aria-current",b===button?"page":"false"));
    if(section===5&&document.querySelector("#job-list"))rows();
  });
  content.addEventListener("click",e=>{
    const movesButton=e.target.closest('[data-moves-tab]');
    if(movesButton){
      movesTab=movesButton.dataset.movesTab;
      content.querySelectorAll('[data-moves-tab]').forEach(button=>button.setAttribute('aria-pressed',String(button===movesButton)));
      rows();
      return;
    }
    const button=e.target.closest("button[data-view]");
    if(!button)return;
    selectedId=button.dataset.view;
    rows();
    const detail=document.querySelector("#job-detail");
    if(detail){detail.tabIndex=-1;detail.focus({preventScroll:true});detail.scrollIntoView({block:"nearest"});}
  });
  content.addEventListener("submit",e=>{
    const form=e.target;
    if(form.matches(".approve-picker")){
      e.preventDefault();
      const button=e.submitter||form.querySelector('button[type="submit"]');
      if(button?.disabled)return;
      notice.textContent="";
      if(button)button.disabled=true;
      api("/api/pickers",{id:form.dataset.id})
        .then(async()=>{await refresh();notice.textContent="Captain approved successfully.";})
        .catch(error=>{notice.textContent=error.message;})
        .finally(()=>{if(button?.isConnected)button.disabled=false;});
      return;
    }
    if(!form.matches(".job-form"))return;
    e.preventDefault();
    const button=e.submitter;
    if(button.disabled)return;
    const data=Object.fromEntries(new FormData(form));
    notice.textContent="";
    button.disabled=true;
    api("/api/jobs",{id:form.dataset.job,version:Number(form.dataset.version),action:form.dataset.action,picker:data.picker,quote:data.quote?Number(data.quote):undefined})
      .then(refresh)
      .catch(error=>{notice.textContent=error.message;notice.scrollIntoView({block:"nearest"});})
      .finally(()=>{button.disabled=false;});
  });
  function showLoadError(error) {
    if(nav)nav.hidden=true;
    panel.classList.remove("panel-auth-page");
    content.classList.remove("panel-auth");
    notice.textContent=error.message;
    content.innerHTML='<button type="button" class="button secondary">Try again</button>';
    content.querySelector("button").addEventListener("click",event=>{
      event.currentTarget.disabled=true;
      refresh().catch(showLoadError);
    });
  }
  refresh().catch(showLoadError);
}

