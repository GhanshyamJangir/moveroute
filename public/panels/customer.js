import {api,action,badge,escape,heading,renderShell,showDate} from '/lib/ui.js';
import {bookingLink,mountAuth} from '/lib/account.js';
import {mountParcelPanel} from '/lib/parcel.js';
import {mountRides} from '/lib/rides.js';

export function showCustomerSignIn(returnTo,title){
  const customerPage=returnTo==='/customer';
  renderShell('<section class="wrap page panel-page customer-app'+(customerPage?' panel-auth-page':'')+'">'+
    (customerPage?'<h1 class="sr-only">Customer account</h1>':heading('Customer',title,''))+
    '<div id="account-form"'+(customerPage?' class="panel-auth"':'')+'></div></section>');
  mountAuth(document.querySelector('#account-form'),'customer',()=>window.location.assign(returnTo));
}

const icons={
  rides:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="5.5" cy="17.5" r="2.4"/><circle cx="18.5" cy="17.5" r="2.4"/><path d="M8 17.5h5l2.4-6H9.5L7.5 8H4"/><path d="M15.5 11.5l3 2.4v1.1"/></svg>',
  parcel:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 7.5 12 3l9 4.5v9L12 21l-9-4.5z"/><path d="M3 7.5 12 12l9-4.5M12 12v9M7.7 5.2l9 4.5"/></svg>',
  profile:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="8" r="3.7"/><path d="M4.5 20c.2-3.8 3.2-6 7.5-6s7.3 2.2 7.5 6"/></svg>'
};

export async function renderCustomer(){
  const {user}=await api('/api/session');
  if(user?.role!=='customer'){
    showCustomerSignIn('/customer');
    return;
  }
  const {jobs}=await api('/api/jobs');
  const movingCards=jobs.map(j=>'<article class="card job-detail"><div class="section-title"><h2>'+escape(j.pickup)+' to '+escape(j.destination)+'</h2>'+badge(j.status)+'</div><p class="booking-date">'+showDate(j.move_date)+'</p><p class="booking-id">'+escape(j.id)+'</p><div class="panel-actions">'+bookingLink(j.id)+'</div></article>').join('')||'<p class="empty">No moving bookings yet.</p>';

  renderShell('<section class="wrap page panel-page customer-app"><div class="app-shell">'+
    '<div class="app-header"><div><p class="app-kicker">MoveRoute</p><h1 id="customer-view-title">Book a ride</h1></div></div>'+
    '<p class="form-error" id="customer-notice" role="alert"></p>'+
    '<div id="customer-rides" class="app-section"></div>'+
    '<div id="customer-parcels" class="app-section" hidden></div>'+
    '<div id="customer-profile" class="app-section" hidden><section class="card customer-profile-card">'+
      '<div class="profile-avatar" aria-hidden="true">'+escape((user.name||'C').trim().charAt(0).toUpperCase())+'</div>'+
      '<h2>'+escape(user.name||'Customer')+'</h2><p class="profile-status">Customer account</p>'+
      '<div class="profile-actions"><button class="button secondary" id="profile-moves-toggle" type="button">Moving bookings ('+jobs.length+')</button>'+action('New moving survey','/survey','secondary')+action('Get moving estimate','/estimate','secondary')+'</div>'+
      '<div id="customer-moving" hidden><h3>Moving history</h3><div class="panel-cards">'+movingCards+'</div></div>'+
      '<button class="button secondary profile-signout" id="customer-logout" type="button">Sign out</button></section></div>'+
    '</div><nav class="customer-bottom-nav" aria-label="Customer navigation">'+
      '<button type="button" data-customer-tab="rides" aria-current="page">'+icons.rides+'<span>Rides</span></button>'+
      '<button type="button" data-customer-tab="parcel" aria-current="false">'+icons.parcel+'<span>Parcel</span></button>'+
      '<button type="button" data-customer-tab="profile" aria-current="false">'+icons.profile+'<span>Profile</span></button>'+
    '</nav></section>');

  const views={rides:document.querySelector('#customer-rides'),parcel:document.querySelector('#customer-parcels'),profile:document.querySelector('#customer-profile')};
  const titles={rides:'Book a ride',parcel:'Send a parcel',profile:'My profile'};
  let rideMounted=false,parcelMounted=false;
  function selectTab(selected){
    for(const [name,element] of Object.entries(views))element.hidden=name!==selected;
    document.querySelectorAll('[data-customer-tab]').forEach(button=>button.setAttribute('aria-current',String(button.dataset.customerTab===selected?'page':'false')));
    document.querySelector('#customer-view-title').textContent=titles[selected];
    if(selected==='rides'&&!rideMounted){rideMounted=true;mountRides(views.rides,'customer');}
    if(selected==='parcel'&&!parcelMounted){parcelMounted=true;mountParcelPanel(views.parcel,'customer');}
    window.scrollTo({top:0,behavior:'instant'});
  }
  document.querySelectorAll('[data-customer-tab]').forEach(button=>button.addEventListener('click',()=>selectTab(button.dataset.customerTab)));
  document.querySelector('#profile-moves-toggle').addEventListener('click',()=>{
    const section=document.querySelector('#customer-moving');
    section.hidden=!section.hidden;
  });
  document.querySelector('#customer-logout').addEventListener('click',async event=>{
    const button=event.currentTarget;
    button.disabled=true;
    try{await api('/api/logout',{});window.location.reload();}
    catch(error){document.querySelector('#customer-notice').textContent=error.message;}
    finally{button.disabled=false;}
  });
  selectTab('rides');
}
