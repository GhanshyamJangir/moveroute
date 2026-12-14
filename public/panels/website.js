import {sizes,itemRates,steps,getEstimate,slots} from "/rates.js";
import {showCustomerSignIn} from "/panels/customer.js";
import {escape,showDate,rupee,today,heading,action,input,select,badge,renderShell,api,handleSubmit} from "/lib/ui.js";
const telephone = "[6-9][0-9]{9}";
const services = [
  {icon:"⌂",title:"Local home shifting",description:"Move furniture, appliances and household items across town.",kind:"Home moves"},
  {icon:"⇄",title:"Intercity shifting",description:"Plan packing, transport and delivery for a move between cities.",kind:"Long distance"},
  {icon:"▤",title:"Office relocation",description:"Organize workstations, equipment and files around your move date.",kind:"Business moves"},
  {icon:"▰",title:"Vehicle transport",description:"Request a survey and custom quotation for moving a car or two-wheeler.",kind:"Special handling"}
];

function serviceCards(count=4) {
  return '<div class="service-grid">'+services.slice(0,count).map(s=>'<article class="service-card"><div class="service-icon" aria-hidden="true">'+s.icon+'</div><p class="kicker">'+s.kind+'</p><h3>'+s.title+'</h3><p>'+s.description+'</p></article>').join("")+'</div>';
}
export function renderHome() {
  renderShell('<section class="wrap hero"><div class="hero-copy"><p class="kicker">Packers &amp; movers</p><h1>Plan your move<br>with <em>confidence.</em></h1><p class="intro">Check an estimated moving cost, request a survey, and follow your belongings from pickup to delivery.</p><div class="actions">'+action("Get Moving Estimate","/estimate")+action("Book a Survey","/survey","secondary")+'</div></div><figure class="hero-image"><img src="/moving-crew.webp" alt="Moving crew loading packed boxes into a truck" width="1400" height="934" fetchpriority="high"><figcaption><strong>One booking.</strong><span>Updates all the way to delivery.</span></figcaption></figure></section><section class="wrap service-section"><div class="section-title"><div><p class="kicker">Our services</p><h2>What are you moving?</h2></div><a class="text-link" href="/services">View all services</a></div>'+serviceCards(3)+'</section><section class="journey"><div class="wrap"><p class="kicker">How it works</p><h2>From first estimate to moving day</h2><ol class="journey-steps"><li><h3>Get an estimate</h3><p>Share your route and inventory to see a sample price range.</p></li><li><h3>Request a survey</h3><p>Choose a video or on-site survey to get a quotation.</p></li><li><h3>Track the move</h3><p>Use your booking ID to see pickup and delivery updates.</p></li></ol></div></section>');
}
export function renderServices() {
  renderShell('<section class="wrap page">'+heading("Services","Find the right moving service","Explore moving options for homes, offices and vehicles.")+serviceCards()+'<section class="callout"><div><h2>Ready to plan your move?</h2><p>Estimate a home or office move, or request a survey for specialised transport.</p></div><div class="actions">'+action("Get Moving Estimate","/estimate")+action("Book a Survey","/survey","secondary")+'</div></section></section>');
}
function readEstimate() {
  try { return JSON.parse(sessionStorage.getItem("moveroute-estimate") ?? "null"); }
  catch { return null; }
}
export function renderEstimate() {
  renderShell('<section class="wrap page">'+heading("Moving estimate","Estimate your moving cost","Enter your route, home size and inventory to see a sample price range.")+'<div class="two-col"><form id="estimate-form" class="card"><h2>Move details</h2><div class="fields">'+
    input("pickupPin","Pickup PIN",'placeholder="302001" required inputmode="numeric" pattern="[1-9][0-9]{5}" maxlength="6"')+
    input("dropPin","Drop PIN",'placeholder="110001" required inputmode="numeric" pattern="[1-9][0-9]{5}" maxlength="6"')+
    select("size","Home size",Object.keys(sizes),"2 BHK")+
    input("distance","Approximate distance (km)",'type="number" min="1" max="4500" required placeholder="e.g. 280"')+
    input("moveDate","Move date",'type="date" min="'+today+'" required')+
    '</div><h3>Floors &amp; lift</h3><div class="fields">'+
    input("pickupFloor","Pickup floor",'type="number" min="0" max="40" value="0" required')+
    input("dropFloor","Drop floor",'type="number" min="0" max="40" value="0" required')+
    '<label class="check"><input type="checkbox" name="pickupLift"> Lift at pickup</label><label class="check"><input type="checkbox" name="dropLift"> Lift at destination</label></div><h3>Bulky items</h3><div class="fields inventory">'+Object.keys(itemRates).map(item=>input("item-"+item,item,'type="number" min="0" max="20" value="0" required')).join("")+'</div><button class="button primary" type="submit">Calculate Estimate</button></form><aside id="estimate-result" class="card estimate-result" aria-live="polite"><p class="kicker">Estimate summary</p><h2>Your moving cost</h2><p class="muted">Fill the move details to see your estimated range and cost breakdown.</p></aside></div></section>');
  const form = document.querySelector("#estimate-form");
  const result = document.querySelector("#estimate-result");
  form.addEventListener("submit", event=>{
    event.preventDefault();
    const data = Object.fromEntries(new FormData(form));
    const estimate = {...data,pickupLift:!!data.pickupLift,dropLift:!!data.dropLift,items:Object.fromEntries(Object.keys(itemRates).map(item=>[item,data["item-"+item]]))};
    const prices = getEstimate(estimate);
    if (!prices) return;
    sessionStorage.setItem("moveroute-estimate",JSON.stringify(estimate));
    result.innerHTML = '<p class="kicker">Estimate summary</p><h2>Estimated range</h2><strong class="price">'+rupee(prices.low)+' – '+rupee(prices.high)+'</strong><p class="muted">Illustrative pricing. Your final quotation follows the survey.</p><dl class="breakdown"><div><dt>Transport</dt><dd>'+rupee(prices.transport)+'</dd></div><div><dt>Packing</dt><dd>'+rupee(prices.packing)+'</dd></div><div><dt>Handling</dt><dd>'+rupee(prices.handling)+'</dd></div></dl>'+action("Book a Survey","/survey");
    if (window.innerWidth<750) result.scrollIntoView({block:"nearest"});
  });
}
export async function renderSurvey() {
  const {user}=await api("/api/session");
  if(user?.role!=="customer"){
    showCustomerSignIn("/survey","Sign in to request a survey");
    return;
  }
  const estimate = readEstimate();
  renderShell('<section class="wrap page">'+heading("Book a survey","Book a moving survey","Share your move details and choose a preferred survey slot.")+'<div class="two-col"><form class="card" id="survey-form"><h2>Contact &amp; move details</h2><div class="fields">'+
    input("name","Full name",'readonly value="'+escape(user.name)+'"')+
    input("phone","Registered mobile",'readonly value="'+escape(user.phone)+'"')+
    input("pickup","Pickup city or area",'required minlength="2" maxlength="80" placeholder="e.g. Jaipur"')+
    input("destination","Destination city or area",'required minlength="2" maxlength="80" placeholder="e.g. Delhi"')+
    select("size","Home size",Object.keys(sizes),estimate?.size??"2 BHK")+
    input("moveDate","Move date",'required type="date" min="'+today+'" value="'+escape(estimate?.moveDate)+'"')+
    select("surveyType","Survey type",["Video","On-site"])+
    input("surveyDate","Preferred survey date",'required type="date" min="'+today+'"')+
    select("surveySlot","Preferred time (IST)",slots)+'</div><p class="form-error" role="alert"></p><button class="button primary" type="submit">Request Survey</button></form><aside class="card side-card"><p class="kicker">After you submit</p><h2>What happens next?</h2><ol class="plain-list"><li>Save your booking ID to check updates later.</li><li>The team confirms your survey date and prepares your quotation.</li><li>Once the move is confirmed, a picker is assigned for pickup and delivery.</li></ol><img src="/moving-crew.webp" alt="Packing and moving team" width="1400" height="934"></aside></div></section>');
  document.querySelector("#survey-form").addEventListener("submit",e=>handleSubmit(e,async data=>{
    const {id}=await api("/api/bookings",{...data,estimate});
    if (estimate) sessionStorage.removeItem("moveroute-estimate");
    const card=document.createElement("section");
    card.className="card success-card";
    card.tabIndex=-1;
    card.innerHTML='<p class="kicker">Request received</p><h2>Save your booking ID</h2><strong class="price">'+escape(id)+'</strong><p>Use this ID and your registered mobile number to see the survey confirmation and future updates.</p>'+action("Track This Move","/track?id="+encodeURIComponent(id));
    document.querySelector("#survey-form").replaceWith(card);
    card.focus();
  }));
}
export function renderTrack() {
  const id = new URLSearchParams(location.search).get("id") || "";
  renderShell('<section class="wrap page track-page">'+heading("Customer tracking","Track your move","Enter the booking ID and mobile number used for your survey request.")+'<form id="track-form" class="card"><div class="track-fields">'+
    input("id","Booking ID",'required maxlength="32" placeholder="MR-…" value="'+escape(id)+'"')+
    input("phone","Registered mobile",'required type="tel" inputmode="tel" pattern="'+telephone+'" placeholder="10-digit mobile"')+
    '<button class="button primary" type="submit">Track Move</button></div><p class="form-error" role="alert"></p></form><div id="tracking-result" aria-live="polite"></div></section>');
  const form = document.querySelector("#track-form");
  const result = document.querySelector("#tracking-result");
  async function show(data) {
    result.textContent="";
    const {booking:b,events}=await api("/api/track",data);
    const current=steps.indexOf(b.status);
    result.innerHTML='<section class="card tracking"><div class="section-title"><div><p class="kicker">'+escape(b.id)+'</p><h2>'+escape(b.pickup)+' to '+escape(b.destination)+'</h2><p>Move date: '+showDate(b.move_date)+'</p></div>'+badge(b.status)+'</div>'+
      (b.quote?'<div class="quote-line"><span>Quotation</span><strong>'+rupee(b.quote)+'</strong></div>':'')+
      (current>=1?'<p class="survey-info">'+escape(b.survey_type)+' survey · '+showDate(b.survey_date)+' · '+escape(b.survey_slot)+' IST</p>':'')+
      '<ol class="timeline">'+steps.map((status,i)=>{
        const entry=events.find(e=>e.status===status);
        return '<li class="'+(i<current?'done':i===current?'current':'pending')+'"'+(i===current?' aria-current="step"':'')+'><span class="timeline-mark" aria-hidden="true">'+(i<current?'✓':i===current?'●':'○')+'</span><div><strong>'+status+'</strong>'+(entry?'<small>'+showDate(entry.created_at)+'</small>':'')+'</div></li>';
      }).join("")+'</ol></section>';
  }
  form.addEventListener("submit",event=>handleSubmit(event,show));
  api("/api/session").then(({user})=>{
    if(user?.role==="customer" && id && !form.elements.phone.value){
      form.elements.phone.value=user.phone;
      form.requestSubmit();
    }
  }).catch(()=>{});
}
