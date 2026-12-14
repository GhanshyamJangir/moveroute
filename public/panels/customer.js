import { api,action,badge,escape,heading,renderShell,showDate } from "/lib/ui.js";
import {bookingLink,mountAuth} from "/lib/account.js";

export function showCustomerSignIn(returnTo,title) {
  renderShell('<section class="wrap page">'+heading("Customer panel",title,"Register once to request surveys and see your bookings.")+'<div id="account-form"></div></section>');
  mountAuth(document.querySelector("#account-form"),"customer",()=>window.location.assign(returnTo));
}

export async function renderCustomer(){
  const {user}=await api("/api/session");
  if(user?.role!=="customer"){
    showCustomerSignIn("/customer","Sign in to your customer panel");
    return;
  }
  const {jobs}=await api("/api/jobs");
  renderShell('<section class="wrap page">'+heading("Customer panel","Your moves","Signed in as "+escape(user.name))+
    '<div class="actions">'+action("Get Moving Estimate","/estimate")+action("Book a Survey","/survey","secondary")+'<button class="button secondary" id="customer-logout">Sign Out</button></div><p class="form-error" id="customer-notice" role="alert"></p>'+
    '<section class="service-section"><h2>My bookings</h2><div class="picker-grid">'+jobs.map(j=>'<article class="card job-detail"><div class="section-title"><div><p class="kicker">'+escape(j.id)+'</p><h2>'+escape(j.pickup)+' to '+escape(j.destination)+'</h2><p>'+showDate(j.move_date)+'</p></div>'+badge(j.status)+'</div><div class="actions">'+bookingLink(j.id)+'</div></article>').join("")+
    (jobs.length?"":'<p class="empty">Your survey requests will appear here.</p>')+'</div></section></section>');
  document.querySelector("#customer-logout").addEventListener("click",async event=>{
    const button=event.currentTarget;
    button.disabled=true;
    try { await api("/api/logout",{});window.location.reload(); }
    catch(error) { document.querySelector("#customer-notice").textContent=error.message; }
    finally { button.disabled=false; }
  });
}
