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
  {name:"Rides",filter:()=>false}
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
      '<label>Assign picker<select name="picker" required><option value="">Choose picker</option>'+pickers.filter(p=>p.status==="active").map(p=>'<option value="'+escape(p.id)+'"'+(job.picker===p.id?' selected':'')+'>'+escape(p.name)+' ('+escape(p.vehicle_type||'vehicle pending')+')</option>').join('')+'</select></label>'+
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
  renderShell('<section class="wrap page panel-page">'+
    '<div class="panel-title" id="staff-title" hidden><h1>'+(admin?"Dashboard":"Assigned moves")+'</h1><button class="button secondary" id="staff-logout" type="button">Sign out</button></div>'+
    (admin?'<nav class="panel-nav" id="staff-nav" aria-label="Admin sections" hidden>'+sections.map((s,i)=>'<button type="button" data-section="'+i+'" aria-current="'+(i===0?'page':'false')+'">'+s.name+'</button>').join("")+'</nav>':'')+
    (admin?'':'<nav class="panel-nav" id="captain-nav" hidden><button type="button" data-captain-tab="moving">Moving jobs</button><button type="button" data-captain-tab="parcels">Small parcels</button><button type="button" data-captain-tab="rides">Passenger Rides</button></nav>')+
    '<p class="form-error" id="panel-notice" role="alert"></p><div id="staff-content"><p role="status">Loading…</p></div><div id="staff-parcels" hidden></div><div id="staff-rides" hidden></div></section>');
  const content=document.querySelector("#staff-content");
  const panel=content.closest(".panel-page");
  const notice=document.querySelector("#panel-notice");
  const title=document.querySelector("#staff-title");
  const nav=document.querySelector("#staff-nav");
  const logout=document.querySelector("#staff-logout");
  const parcelRoot=document.querySelector("#staff-parcels");
  const ridesRoot=document.querySelector("#staff-rides");
  const captainNav=document.querySelector("#captain-nav");
  let parcelMounted=false,ridesMounted=false;
  const viewParcel=()=>{content.hidden=true;parcelRoot.hidden=false;ridesRoot.hidden=true;if(!parcelMounted){parcelMounted=true;mountParcelPanel(parcelRoot,role);}};
  const viewRides=()=>{content.hidden=true;parcelRoot.hidden=true;ridesRoot.hidden=false;if(!ridesMounted){ridesMounted=true;mountRides(ridesRoot,role);}};
  const viewMoving=()=>{content.hidden=false;parcelRoot.hidden=true;ridesRoot.hidden=true;};
  captainNav?.addEventListener("click",e=>{const b=e.target.closest("[data-captain-tab]");if(b){if(b.dataset.captainTab==="parcels")viewParcel();else if(b.dataset.captainTab==="rides")viewRides();else viewMoving();}});
  let jobs=[],pickers=[],section=0, search="", statusFilter="", selectedId="";
  const matching=job=>sections[section].filter(job) &&
    (!statusFilter || job.status===statusFilter) && ([job.customer,job.phone,job.pickup,job.destination,job.id].join(" ").toLowerCase().includes(search));
  function rows() {
    const visible=jobs.filter(matching);
    const list=document.querySelector("#job-list");
    if(admin && sections[section].name==="Pickers"){
      list.innerHTML=pickers.length?'<div class="table-wrap panel-table"><table role="table" aria-label="Registered pickers"><thead role="rowgroup"><tr role="row"><th scope="col">Picker</th><th scope="col">Service city</th><th scope="col">Vehicle / Aadhaar</th><th scope="col">Documents</th><th scope="col">Status</th><th scope="col">Action</th></tr></thead><tbody role="rowgroup">'+
        pickers.map(p=>'<tr role="row"><td role="cell" class="row-heading"><strong>'+escape(p.name)+'</strong><small>'+escape(p.email)+'</small><small>'+escape(p.phone)+'</small></td><td role="cell" data-label="City">'+escape(p.city)+'</td><td role="cell" data-label="Details">'+escape(p.vehicle_no||"—")+'<small>Aadhaar: '+escape(p.aadhaar_no||"Not provided")+'</small></td><td role="cell" data-label="Documents">'+(p.documents_complete?['aadhaarFront','aadhaarBack','vehicleRc','drivingLicense','livePhoto'].map((kind,i)=>'<a class="picker-doc-link" target="_blank" rel="noopener" href="/api/picker-document?id='+encodeURIComponent(p.id)+'&kind='+kind+'">'+['Aadhaar front','Aadhaar back','Vehicle RC','Driving licence','Live photo'][i]+'</a>').join(''):'<span>Documents missing</span>')+'</td><td role="cell" data-label="Status">'+escape(p.status)+'</td><td role="cell" class="row-action">'+
        (p.status==="pending"&&p.documents_complete?'<form class="approve-picker" data-id="'+escape(p.id)+'"><button class="button primary" type="submit">Approve picker</button></form>':'<span class="desktop-only">—</span>')+'</td></tr>').join("")+'</tbody></table></div>':'<div class="empty">No pickers registered.</div>';
      return;
    }
    if(!visible.length) {
      list.innerHTML='<div class="empty">'+(admin?'No matching moves.':'No assigned moves.')+'</div>';
      return;
    }
    if (admin) {
      const selected=visible.find(j=>j.id===selectedId);
      list.innerHTML='<div class="table-wrap panel-table"><table role="table" aria-label="Moves"><thead role="rowgroup"><tr role="row"><th scope="col">Customer</th><th scope="col">Route</th><th scope="col">Move date</th><th scope="col">Status</th><th scope="col">Picker</th><th scope="col">Action</th></tr></thead><tbody role="rowgroup">'+
        visible.map(j=>'<tr role="row"><td role="cell" class="row-heading"><strong>'+escape(j.customer)+'</strong><small>'+escape(j.phone)+'</small></td><td role="cell" class="row-route">'+escape(j.pickup)+' to '+escape(j.destination)+'</td><td role="cell" data-label="Move date">'+showDate(j.move_date)+'</td><td role="cell" data-label="Status">'+badge(j.status)+'</td><td role="cell" data-label="Picker">'+escape(j.picker_name||"Unassigned")+'</td><td role="cell" class="row-action"><button type="button" data-view="'+escape(j.id)+'" class="button secondary" aria-label="Manage move for '+escape(j.customer)+'">Manage</button></td></tr>').join("")+
        '</tbody></table></div>'+(selected?'<article class="card job-detail" id="job-detail"><div class="section-title"><h2>'+escape(selected.customer)+'</h2>'+badge(selected.status)+'</div>'+jobSummary(selected,true)+jobActions(selected,true,pickers)+'</article>':'');
    } else {
      list.innerHTML='<div class="panel-cards">'+visible.map(j=>'<article class="card job-detail"><div class="section-title"><h2>'+escape(j.pickup)+' to '+escape(j.destination)+'</h2>'+badge(j.status)+'</div><p class="picker-contact">'+escape(j.customer)+' <a href="tel:+91'+escape(j.phone)+'" class="text-link">'+escape(j.phone)+'</a></p>'+jobSummary(j,false)+jobActions(j,false)+'</article>').join("")+'</div>';
    }
  }
  function showJobs() {
    const metrics=[
      ["Total enquiries",jobs.length],
      ["Survey scheduled",jobs.filter(j=>j.status===steps[1]).length],
      ["Quotations shared",jobs.filter(j=>j.quote!==null).length],
      ["Active moves",jobs.filter(j=>steps.indexOf(j.status)>=3 && j.status!==steps[6]).length]
    ];
    content.innerHTML=(admin?'<div class="metrics">'+metrics.map(([name,value])=>'<article class="card"><strong>'+value+'</strong><span>'+name+'</span></article>').join("")+'</div><div class="filters"><label>Search<input type="search" id="job-search" placeholder="Name, route or booking ID"></label><label>Status<select id="job-filter"><option value="">All statuses</option>'+options(steps,statusFilter)+'</select></label><button class="button secondary" id="refresh-jobs" type="button">Refresh</button></div>':
      '<div class="picker-banner"><span>'+jobs.length+' '+(jobs.length===1?'move':'moves')+'</span><button class="button secondary" id="refresh-jobs" type="button">Refresh</button></div>')+'<div id="job-list"></div>';
    if(admin){
      const box=document.querySelector("#job-search");
      box.value=search;
      box.addEventListener("input",()=>{search=box.value.trim().toLowerCase();rows();});
      document.querySelector("#job-filter").addEventListener("change",e=>{statusFilter=e.target.value;rows();});
    }
    document.querySelector("#refresh-jobs").addEventListener("click",()=>refresh().catch(error=>{notice.textContent=error.message;}));
    rows();
  }
  function login() {
    title.hidden=true;
    if(nav)nav.hidden=true;
    if(captainNav)captainNav.hidden=true;
    parcelRoot.hidden=true;content.hidden=false;
    panel.classList.add("panel-auth-page");
    content.classList.add("panel-auth");
    mountAuth(content,role,refresh);
  }
  async function refresh() {
    const {user}=await api("/api/session");
    notice.textContent="";
    if(user?.role!==role) {login();return;}
    panel.classList.remove("panel-auth-page");
    content.classList.remove("panel-auth");
    title.hidden=false;
    if(user.status==="pending"){
      if(nav)nav.hidden=true;
      if(captainNav)captainNav.hidden=true;
      parcelRoot.hidden=true;
      ridesRoot.hidden=true;
      content.hidden=false;
      content.innerHTML='<article class="card entry-card"><h2>Approval pending</h2><p>Your Captain registration is awaiting Admin approval. Please ask Admin to approve your documents, then press Check approval.</p><button type="button" class="button secondary" id="check-captain-approval">Check approval</button><p class="approval-check-message" role="status"></p></article>';
      content.querySelector("#check-captain-approval").addEventListener("click",async event=>{
        const button=event.currentTarget;
        const message=content.querySelector(".approval-check-message");
        button.disabled=true;
        message.textContent="Checking approval...";
        try{
          const result=await api("/api/session");
          if(result.user?.role!==role){message.textContent="Your session has ended. Please sign in again.";return;}
          if(result.user.status==="pending"){
            message.textContent="Still pending. Admin has not approved this Captain account yet.";
          }else if(result.user.status==="active"){
            message.textContent="Approved! Opening your Captain dashboard...";
            await refresh();
          }else{
            message.textContent="Account is not active. Contact Admin.";
          }
        }catch(error){message.textContent=error.message;}
        finally{button.disabled=false;}
      });
      return;
    }
    const data=await api("/api/jobs");
    jobs=data.jobs;
    pickers=data.pickers||[];
    if(nav)nav.hidden=false;
    if(captainNav)captainNav.hidden=false;
    showJobs();
    if(admin&&section===6)viewParcel();
    if(admin&&section===7)viewRides();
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
    if(section===6)viewParcel();else if(section===7)viewRides();else viewMoving();
    document.querySelectorAll("#staff-nav button").forEach(b=>b.setAttribute("aria-current",b===button?"page":"false"));
    if(document.querySelector("#job-list"))rows();
  });
  content.addEventListener("click",e=>{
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
        .then(async()=>{
          await refresh();
          notice.textContent="Captain approved successfully. Captain can now tap Check approval in their panel.";
        })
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

