import {mountAppPages} from '/lib/app-pages.js';
import {mountAppExperience} from '/lib/app-experience.js';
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


  renderShell('<section class="wrap page panel-page customer-app mr-redesign"><div class="app-shell">'+
    '<header class="app-header mr-app-heading"><div class="mr-bike-brand"><b>MoveRoute</b><small>Bike &amp; Auto · Jaipur</small></div><button class="mr-header-button" type="button" id="customer-notifications" aria-label="Notifications"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9m-8 12a2 2 0 0 0 4 0"/></svg></button></header><h1 class="sr-only" id="customer-view-title">Book a ride</h1>'+
    '<p class="form-error" id="customer-notice" role="alert"></p>'+
    '<div id="customer-rides" class="app-section"></div>'+
    '<div id="customer-parcels" class="app-section" hidden></div>'+
    '<div id="customer-profile" class="app-section" hidden><section class="card customer-profile-card">'+
      '<div class="profile-avatar" aria-hidden="true">'+escape((user.name||'C').trim().charAt(0).toUpperCase())+'</div>'+
      '<div class="mr-profile-identity-copy"><h2>'+escape(user.name||'Customer')+'</h2><p class="profile-status">'+escape(user.phone||'Customer account')+'</p></div>'+
      '<section class="mr-profile-section"><h3>Saved places</h3><div id="customer-saved-places"></div></section>'+
      '<button type="button" class="button secondary" id="customer-trip-history">Trip history</button>'+
      '<details class="mr-profile-section"><summary>Support</summary><div class="profile-actions"><button type="button" class="button secondary" data-customer-support="rides">Ride support</button></div></details>'+
      '<p><a href="/privacy" data-app-open="privacy">Privacy policy</a> · <a href="/delete-account" data-app-open="delete-account">Delete account</a></p>'+
      '<button class="button secondary profile-signout" id="customer-logout" type="button">Sign out</button></section></div>'+
    '</div><nav class="customer-bottom-nav" aria-label="Customer navigation">'+
      '<button type="button" data-customer-tab="rides" aria-current="page">'+icons.rides+'<span>Home</span></button>'+
      '<button type="button" data-customer-tab="history" aria-current="false">'+icons.parcel+'<span>My rides</span></button>'+
      '<button type="button" data-customer-tab="profile" aria-current="false">'+icons.profile+'<span>Profile</span></button>'+
    '</nav></section>');

  const panel=document.querySelector('.customer-app');
  const pages=mountAppPages(panel);
  let rideLocked=false;
  function focusRide(locked){
    if(locked===rideLocked)return;
    rideLocked=locked;
    pages.setLocked(locked);
    panel.classList.toggle('mr-ride-nav-locked',locked);
    for(const button of panel.querySelectorAll('[data-customer-tab],#customer-notifications')){
      button.disabled=locked&&button.dataset.customerTab!=='rides';
    }
    if(locked){
      for(const dialog of panel.querySelectorAll('dialog[open]'))dialog.close();
      selectTab('rides');
    }
  }
  document.addEventListener('click',event=>{
    if(!rideLocked)return;
    const link=event.target.closest('a[href]');
    if(!link||views.rides.contains(link))return;
    event.preventDefault();
    event.stopImmediatePropagation();
  },true);
  document.addEventListener('moveroute:native-back',event=>{
    if(!panel.isConnected)return;
    if(pages.back()||rideLocked)event.preventDefault();
  });
  const views={rides:document.querySelector('#customer-rides'),parcel:document.querySelector('#customer-parcels'),profile:document.querySelector('#customer-profile')};
  const titles={rides:'Book a ride',parcel:'Send a parcel',profile:'My profile'};
  let rideMounted=false,parcelMounted=false;
  const saved=views.profile.querySelector('#customer-saved-places');
  const savedKey=name=>'mr-place:'+user.id+':'+name.toLowerCase();
  const readSavedPlace=name=>{try{return localStorage.getItem(savedKey(name))||'';}catch{return '';}};
  function renderSavedPlaces(){
    saved.innerHTML=['Home','Work'].map(name=>{
      const address=readSavedPlace(name);
      return '<p><strong>'+name+'</strong><span>'+escape(address||'')+'</span><button type="button" class="button secondary" data-edit-saved="'+name+'">'+(address?'Edit':'Add')+'</button>'+
        (address?'<button type="button" class="button secondary" data-use-saved="'+name+'">Use</button>':'')+'</p>';
    }).join('');
  }
  saved.addEventListener('click',event=>{
    const destination=event.target.closest('[data-use-saved]')?.dataset.useSaved;
    if(destination){
      const address=readSavedPlace(destination);
      if(!address)return;
      selectTab('rides');
      const form=views.rides.querySelector('#ride-book-form');
      if(form){
        form.querySelector('.ride-vehicle-step:not([hidden]) .ride-vehicle-back')?.click();
        form.dispatchEvent(new CustomEvent('moveroute:search-place',{detail:{name:'drop',query:address}}));
      }
      return;
    }
    const name=event.target.closest('[data-edit-saved]')?.dataset.editSaved;
    if(!name)return;
    const key=savedKey(name);
    try{
      const address=window.prompt(name+' address',localStorage.getItem(key)||'');
      if(address===null)return;
      localStorage.setItem(key,address.trim().slice(0,240));
      renderSavedPlaces();
      views.rides.dispatchEvent(new Event('moveroute:saved-places'));
    }catch{}
  });
  function selectTab(selected){
    if(rideLocked&&selected!=='rides')return;
    if(selected==='history'){document.querySelector('#customer-trip-history').click();return;}
    if(selected==='rides')views.rides.querySelector('[data-ride-done]')?.click();
    for(const [name,element] of Object.entries(views))element.hidden=name!==selected;
    document.querySelectorAll('[data-customer-tab]').forEach(button=>button.setAttribute('aria-current',String(button.dataset.customerTab===selected?'page':'false')));
    document.querySelector('#customer-view-title').textContent=titles[selected];
    if(selected==='profile')renderSavedPlaces();
    if(selected==='rides'&&!rideMounted){rideMounted=true;mountRides(views.rides,'customer',{readSavedPlace,onRideFocus:focusRide,openSavedPlaces:()=>{selectTab('profile');saved.querySelector('button')?.focus();}});}
    if(selected==='parcel'&&!parcelMounted){parcelMounted=true;mountParcelPanel(views.parcel,'customer');}
    window.scrollTo({top:0,behavior:'instant'});
  }
  document.querySelectorAll('[data-customer-tab]').forEach(button=>button.addEventListener('click',()=>selectTab(button.dataset.customerTab)));
  views.profile.querySelectorAll('[data-customer-support]').forEach(button=>button.addEventListener('click',()=>selectTab(button.dataset.customerSupport)));
  document.querySelector('#customer-trip-history').addEventListener('click',()=>{
    selectTab('rides');
    views.rides.dispatchEvent(new Event('moveroute:trip-history'));
    panel.querySelectorAll('[data-customer-tab]').forEach(b=>b.setAttribute('aria-current',b.dataset.customerTab==='history'?'page':'false'));
  });
  const notifications=document.createElement('dialog');
  notifications.className='mr-notifications';
  notifications.setAttribute('aria-labelledby','mr-notifications-title');
  notifications.innerHTML='<div class="section-title"><h2 id="mr-notifications-title">Notifications</h2><form method="dialog"><button class="button secondary">Close</button></form></div><div class="mr-notifications-list" aria-live="polite"></div>';
  document.querySelector('.customer-app').append(notifications);
  document.querySelector('#customer-notifications').addEventListener('click',async()=>{
    const list=notifications.querySelector('.mr-notifications-list');
    list.textContent='Loading…';
    notifications.showModal();
    try{
      const {notifications:items}=await api('/api/app-notifications');
      list.innerHTML=items.map(item=>'<article><strong>'+escape(item.title)+'</strong><p>'+escape(item.body)+'</p></article>').join('')||'<p>No unread notifications.</p>';
    }catch(error){list.textContent=error.message;}
  });
  mountAppExperience('customer',views.profile.querySelector('.customer-profile-card'));
  document.querySelector('#customer-logout').addEventListener('click',async event=>{
    const button=event.currentTarget;
    button.disabled=true;
    try{await api('/api/logout',{});window.location.reload();}
    catch(error){document.querySelector('#customer-notice').textContent=error.message;}
    finally{button.disabled=false;}
  });
  selectTab('rides');
  window.dispatchEvent(new Event('moveroute:panel-ready'));
}
