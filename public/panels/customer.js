import { api,action,badge,escape,heading,renderShell,showDate } from "/lib/ui.js";
import {bookingLink,mountAuth} from "/lib/account.js";
import {mountParcelPanel} from "/lib/parcel.js";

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
    '<div class="panel-actions">'+action("Book a survey","/survey")+action("Get estimate","/estimate","secondary")+'</div><div class="parcel-switcher"><button type="button" data-customer-tab="parcel" class="button secondary">Small Parcel Service</button><button type="button" data-customer-tab="moving" class="button secondary">Moving Bookings</button></div><p class="form-error" id="customer-notice" role="alert"></p><div id="customer-moving">'+
    '<div class="panel-cards">'+jobs.map(j=>'<article class="card job-detail"><div class="section-title"><h2>'+escape(j.pickup)+' to '+escape(j.destination)+'</h2>'+badge(j.status)+'</div><p class="booking-date">'+showDate(j.move_date)+'</p><p class="booking-id">'+escape(j.id)+'</p><div class="panel-actions">'+bookingLink(j.id)+'</div></article>').join("")+
    (jobs.length?"":'<p class="empty">No bookings yet.</p>')+'</div></div><div id="customer-parcels" hidden></div></section>');
  const moving=document.querySelector('#customer-moving'),parcels=document.querySelector('#customer-parcels');
  let parcelMounted=false;
  document.querySelectorAll('[data-customer-tab]').forEach(button=>button.addEventListener('click',()=>{
    const show=button.dataset.customerTab==='parcel';moving.hidden=show;parcels.hidden=!show;
    if(show&&!parcelMounted){parcelMounted=true;mountParcelPanel(parcels,'customer');}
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
