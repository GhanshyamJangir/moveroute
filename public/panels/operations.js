import {steps} from "/rates.js";
import {mountAuth} from "/lib/account.js";
import {badge,escape,showDate,rupee,input,options,renderShell,api,handleSubmit} from "/lib/ui.js";
const sections = [
  {name:"Overview",filter:()=>true},
  {name:"Enquiries",filter:j=>j.status===steps[0]},
  {name:"Surveys",filter:j=>j.status===steps[1]},
  {name:"Quotations",filter:j=>[steps[2],steps[3]].includes(j.status)},
  {name:"Moves",filter:j=>steps.indexOf(j.status)>=3},
  {name:"Pickers",filter:()=>false}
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
      '<label>Assign picker<select name="picker" required><option value="">Choose picker</option>'+pickers.filter(p=>p.status==="active").map(p=>'<option value="'+escape(p.id)+'"'+(job.picker===p.id?' selected':'')+'>'+escape(p.name)+'</option>').join("")+'</select></label>'+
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
  const title=admin?"Main / Admin panel":"Picker panel";
  renderShell('<section class="staff wrap page"><div class="staff-layout"><aside class="sidebar"><p class="kicker">MoveRoute Operations</p><h2>'+title+'</h2>'+
    (admin?'<nav id="staff-nav" aria-label="Admin sections">'+sections.map((s,i)=>'<button type="button" data-section="'+i+'" aria-current="'+(i===0?'page':'false')+'">'+s.name+'</button>').join("")+'</nav>':'<p class="muted">Assigned pickups and delivery updates.</p>')+
    '<div class="sidebar-links"><a href="/main">Main / Admin</a><a href="/customer">Customer</a><a href="/picker">Picker</a></div></aside><div class="staff-main">'+
    '<div class="staff-title"><div><p class="kicker">Operations</p><h1>'+ (admin?"Enquiry Dashboard":"Assigned Moves")+'</h1></div><button class="button secondary" id="switch-role" type="button" hidden>'+ "Sign out"+'</button></div>'+
    '<p class="form-error" id="panel-notice" role="alert"></p><div id="staff-content"><p>Loading panel…</p></div></div></div></section>');
  const content=document.querySelector("#staff-content");
  const notice=document.querySelector("#panel-notice");
  const switchRole=document.querySelector("#switch-role");
  let jobs=[],pickers=[],section=0, search="", statusFilter="", selectedId="";
  const matching=job=>sections[section].filter(job) &&
    (!statusFilter || job.status===statusFilter) && ([job.customer,job.phone,job.pickup,job.destination,job.id].join(" ").toLowerCase().includes(search));
  function rows() {
    const visible=jobs.filter(matching);
    const list=document.querySelector("#job-list");
    if(admin && sections[section].name==="Pickers"){
      list.innerHTML=pickers.length?'<div class="table-wrap"><table><thead><tr><th>Picker</th><th>Service city</th><th>Status</th><th>Action</th></tr></thead><tbody>'+
        pickers.map(p=>'<tr><td><strong>'+escape(p.name)+'</strong><small>'+escape(p.email)+'</small><small>'+escape(p.phone)+'</small></td><td>'+escape(p.city)+'</td><td>'+escape(p.status)+'</td><td>'+
        (p.status==="pending"?'<form class="approve-picker" data-id="'+escape(p.id)+'"><button class="button primary" type="submit">Approve Picker</button></form>':'—')+'</td></tr>').join("")+'</tbody></table></div>':'<div class="empty">No pickers have registered yet.</div>';
      return;
    }
    if(!visible.length) {
      list.innerHTML='<div class="empty">'+(admin?'No moves match this view.':'No moves are assigned to this picker yet.')+'</div>';
      return;
    }
    if (admin) {
      const selected=visible.find(j=>j.id===selectedId);
      list.innerHTML='<div class="table-wrap"><table><thead><tr><th>Customer</th><th>Route</th><th>Move date</th><th>Status</th><th>Picker</th><th>Action</th></tr></thead><tbody>'+
        visible.map(j=>'<tr><td><strong>'+escape(j.customer)+'</strong><small>'+escape(j.phone)+'</small></td><td>'+escape(j.pickup)+' to '+escape(j.destination)+'</td><td>'+showDate(j.move_date)+'</td><td>'+badge(j.status)+'</td><td>'+escape(j.picker_name||"Unassigned")+'</td><td><button type="button" data-view="'+escape(j.id)+'" class="text-link">Manage</button></td></tr>').join("")+
        '</tbody></table></div>'+(selected?'<article class="card job-detail" id="job-detail"><div class="section-title"><div><p class="kicker">'+escape(selected.id)+'</p><h2>'+escape(selected.customer)+'</h2></div>'+badge(selected.status)+'</div>'+jobSummary(selected,true)+jobActions(selected,true,pickers)+'</article>':'');
    } else {
      list.innerHTML='<div class="picker-grid">'+visible.map(j=>'<article class="card job-detail"><div class="section-title"><div><p class="kicker">'+escape(j.id)+'</p><h2>'+escape(j.pickup)+' to '+escape(j.destination)+'</h2></div>'+badge(j.status)+'</div><p>'+escape(j.customer)+' · <a href="tel:+91'+escape(j.phone)+'">'+escape(j.phone)+'</a></p>'+jobSummary(j,false)+jobActions(j,false)+'</article>').join("")+'</div>';
    }
  }
  function showJobs(account) {
    const metrics=[
      ["Total enquiries",jobs.length],
      ["Survey scheduled",jobs.filter(j=>j.status===steps[1]).length],
      ["Quotations shared",jobs.filter(j=>j.quote!==null).length],
      ["Active moves",jobs.filter(j=>steps.indexOf(j.status)>=3 && j.status!==steps[6]).length]
    ];
    content.innerHTML=(admin?'<div class="metrics">'+metrics.map(([name,value])=>'<article class="card"><strong>'+value+'</strong><span>'+name+'</span></article>').join("")+'</div><div class="filters"><label>Search moves<input type="search" id="job-search" placeholder="Name, route or booking ID"></label><label>Status<select id="job-filter"><option value="">All statuses</option>'+options(steps,statusFilter)+'</select></label><button class="button secondary" id="refresh-jobs" type="button">Refresh</button></div>':
      '<div class="picker-banner"><p><strong>'+escape(account.name)+'</strong> · '+jobs.length+' assigned '+(jobs.length===1?'move':'moves')+'</p><button class="button secondary" id="refresh-jobs" type="button">Refresh</button></div>')+'<div id="job-list"></div>';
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
    switchRole.hidden=true;
    mountAuth(content,role,refresh);
  }
  async function refresh() {
    const {user}=await api("/api/session");
    if(user?.role!==role) {login();return;}
    switchRole.hidden=false;
    if(user.status==="pending"){
      content.innerHTML='<article class="card entry-card"><h2>Approval pending</h2><p>Your registration is saved. Once Main / Admin approves it, your assigned moves will appear here.</p><button type="button" class="button secondary">Check Approval</button></article>';
      content.querySelector("button").addEventListener("click",()=>refresh().catch(error=>{notice.textContent=error.message;}));
      return;
    }
    const data=await api("/api/jobs");
    jobs=data.jobs;
    pickers=data.pickers||[];
    showJobs(user);
  }
  switchRole.addEventListener("click",async()=>{
    switchRole.disabled=true;
    try{await api("/api/logout",{});login();}
    catch(error){notice.textContent=error.message;}
    finally{switchRole.disabled=false;}
  });
  document.querySelector("#staff-nav")?.addEventListener("click",e=>{
    const button=e.target.closest("button[data-section]");
    if(!button)return;
    section=Number(button.dataset.section);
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
      handleSubmit(e,async()=>{
        await api("/api/pickers",{id:form.dataset.id});
        await refresh();
      });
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
  refresh().catch(error=>{content.innerHTML='<p>Panel unavailable.</p>';notice.textContent=error.message;});
}

