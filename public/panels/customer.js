import { api,action,badge,escape,heading,renderShell,showDate } from "/lib/ui.js";
import {bookingLink,mountAuth} from "/lib/account.js";
import {mountParcelPanel} from "/lib/parcel.js";
import {mountRides} from "/lib/rides.js";

export function showCustomerSignIn(returnTo,title) {
  const customerPage=returnTo==="/customer";
  renderShell('<section class="wrap page panel-page'+(customerPage?' panel-auth-page':'')+'">'+
    (customerPage?'<h1 class="sr-only">Customer account</h1>':heading("Customer",title,"Sign in or create an account."))+
    '<div id="account-form"'+(customerPage?' class="panel-auth"':'')+'></div></section>');
  mountAuth(document.querySelector("#account-form"),"customer",()=>window.location.assign(returnTo));
}

export async function renderCustomer(){
  const {user}=await api("/api/session");
  if(user?.role!=="customer"){
    showCustomerSignIn("/customer");
    return;
  }
  const {jobs}=await api("/api/jobs");
  renderShell('<section class="wrap page panel-page"><div class="panel-title"><h1>My bookings</h1><button class="button secondary" id="customer-logout" type="button">Sign out</button></div>'+
    '<div class="panel-actions">'+action("Book a survey","/survey")+action("Get estimate","/estimate","secondary")+'</div><div class="parcel-switcher"><button type="button" data-customer-tab="parcel" class="button secondary">Small Parcel Service</button><button type="button" data-customer-tab="moving" class="button secondary">Moving Bookings</button><button type="button" data-customer-tab="rides" class="button secondary">Passenger Rides</button></div><p class="form-error" id="customer-notice" role="alert"></p><div id="customer-moving">'+
    '<div class="panel-cards">'+jobs.map(j=>'<article class="card job-detail"><div class="section-title"><h2>'+escape(j.pickup)+' to '+escape(j.destination)+'</h2>'+badge(j.status)+'</div><p class="booking-date">'+showDate(j.move_date)+'</p><p class="booking-id">'+escape(j.id)+'</p><div class="panel-actions">'+bookingLink(j.id)+'</div></article>').join("")+
    (jobs.length?"":'<p class="empty">No bookings yet.</p>')+'</div></div><div id="customer-parcels" hidden></div><div id="customer-rides" hidden></div></section>');
  const moving=document.querySelector('#customer-moving'),parcels=document.querySelector('#customer-parcels');
  const rides=document.querySelector('#customer-rides');
  let parcelMounted=false,ridesMounted=false;
  document.querySelectorAll('[data-customer-tab]').forEach(button=>button.addEventListener('click',()=>{
    const selected=button.dataset.customerTab;moving.hidden=selected!=='moving';parcels.hidden=selected!=='parcel';rides.hidden=selected!=='rides';
    if(selected==='parcel'&&!parcelMounted){parcelMounted=true;mountParcelPanel(parcels,'customer');}
    if(selected==='rides'&&!ridesMounted){ridesMounted=true;mountRides(rides,'customer');}
  }));
  // Default to parcel booking, while keeping existing moving bookings available.
  document.querySelector('[data-customer-tab="parcel"]')?.click();
  document.querySelector("#customer-logout").addEventListener("click",async event=>{
    const button=event.currentTarget;
    button.disabled=true;
    try { await api("/api/logout",{});window.location.reload(); }
    catch(error) { document.querySelector("#customer-notice").textContent=error.message; }
    finally { button.disabled=false; }
  });
}
