import { steps } from "/rates.js";
const app = document.querySelector("#app");
const path = location.pathname.replace(/\/$/,"") || "/";
const page = path==="/admin" ? "/main" : path;
const panelPages = { "/main": true, "/customer": true, "/picker": true };
const isPanelPage = !!panelPages[page];
const money = new Intl.NumberFormat("en-IN",{style:"currency",currency:"INR",maximumFractionDigits:0});
const niceDate = new Intl.DateTimeFormat("en-IN",{day:"numeric",month:"short",year:"numeric",timeZone:"Asia/Kolkata"});
const today = new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Kolkata",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
const escape = v => String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const showDate = date => date ? niceDate.format(new Date(date.length===10 ? date+"T12:00:00Z" : date)) : "—";
const rupee = amount => money.format(amount);
const options = (values,selected) => values.map(v=>'<option'+(v===selected?' selected':'')+'>'+escape(v)+'</option>').join("");
const brand = '<a class="brand brand-logo" href="/"><img src="/moveroute-logo.png" alt="MoveRoute"></a>';

const heading = (label,title,description) => '<header class="page-heading"><p class="kicker">'+label+'</p><h1>'+title+'</h1><p class="intro">'+description+'</p></header>';
const action = (label,href,style="primary") => '<a class="button '+style+'" href="'+href+'">'+label+'</a>';
const input = (name,label,attrs="") => '<label>'+label+' <input name="'+name+'" '+attrs+'></label>';
const select = (name,label,items,selected) => '<label>'+label+'<select name="'+name+'">'+options(items,selected)+'</select></label>';
const badge = status => '<span class="badge stage-'+Math.max(0,steps.indexOf(status))+'">'+escape(status)+'</span>';

function renderShell(content) {
  if (isPanelPage) {
    app.innerHTML = '<header class="panel-bar"><div class="wrap panel-bar-inner">'+brand+'</div></header><main id="content" class="panel-body">'+content+'</main>';
    ensurePanelLoader();
    if (!globalThis.__moveRoutePanelSplashShown) {
      globalThis.__moveRoutePanelSplashShown = true;
      showPanelLoader('Opening panel...', 1550);
    }
    return;
  }
  const links = [["/","Home"],["/services","Services"],["/estimate","Moving Estimate"],["/track","Track Move"]];
  const nav = links.map(([href,label])=>'<a href="'+href+'"'+(page===href?' aria-current="page"':'')+'>'+label+'</a>').join("");
  app.innerHTML = '<header class="topbar"><div class="wrap top-inner">'+brand+'<button class="menu button secondary" aria-expanded="false" aria-controls="public-nav">Menu</button><nav id="public-nav" aria-label="Main navigation">'+nav+action("Book a Survey","/survey")+'</nav></div></header><main id="content">'+content+'</main><footer class="footer"><div class="wrap footer-inner"><div>'+brand+'<p>Plan, book and track your move.</p></div></div></footer>';
  const menu = app.querySelector(".menu");
  menu.addEventListener("click",()=>{
    const open=menu.getAttribute("aria-expanded")==="true";
    menu.setAttribute("aria-expanded",String(!open));
    app.querySelector("#public-nav").classList.toggle("open",!open);
  });
}

function ensurePanelLoader(){
  if (!document.querySelector('#panel-loader')) {
    document.body.insertAdjacentHTML('beforeend',
      '<div id="panel-loader" class="panel-loader" aria-hidden="true">'+
        '<div class="panel-loader-card">'+
          '<div class="panel-loader-visual">'+
            '<img class="panel-loader-logo" src="/moveroute-logo.png" alt="MoveRoute">'+
            '<div class="panel-loader-road"><span></span></div>'+
          '</div>'+
          '<p class="panel-loader-title">MoveRoute</p>'+
          '<p class="panel-loader-message">Loading...</p>'+
          '<div class="panel-loader-dots" aria-hidden="true"><span></span><span></span><span></span></div>'+
        '</div>'+
      '</div>'
    );
  }
}

let loaderDepth = 0;
let loaderShownAt = 0;
let loaderTimer = null;

function showPanelLoader(message='Loading...', minimumVisibleMs=900){
  if (!isPanelPage) return;
  ensurePanelLoader();
  const loader = document.querySelector('#panel-loader');
  loader.querySelector('.panel-loader-message').textContent = message;
  loader.dataset.minVisible = String(minimumVisibleMs);
  loader.classList.add('visible');
  loader.setAttribute('aria-hidden','false');
  if (loaderDepth===0) loaderShownAt = Date.now();
  loaderDepth += 1;
  if (loaderTimer) {
    clearTimeout(loaderTimer);
    loaderTimer = null;
  }
}

function hidePanelLoader(force=false){
  if (!isPanelPage) return;
  const loader = document.querySelector('#panel-loader');
  if (!loader) return;
  if (!force) loaderDepth = Math.max(0, loaderDepth - 1);
  if (!force && loaderDepth>0) return;
  const minimumVisibleMs = Number(loader.dataset.minVisible || 900);
  const elapsed = Date.now() - loaderShownAt;
  const delay = Math.max(0, minimumVisibleMs - elapsed);
  if (loaderTimer) clearTimeout(loaderTimer);
  loaderTimer = setTimeout(()=>{
    loader.classList.remove('visible');
    loader.setAttribute('aria-hidden','true');
    loaderDepth = 0;
    loaderTimer = null;
  }, delay);
}

async function runWithPanelLoader(message, work, minimumVisibleMs=900){
  showPanelLoader(message, minimumVisibleMs);
  try { return await work(); }
  finally { hidePanelLoader(); }
}

async function api(url,body) {
  const run = async () => {
    const res = await fetch(url,body===undefined?{}:{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});
    const result = await res.json().catch(()=>({}));
    if (!res.ok) throw new Error(result.error || "Something went wrong. Please try again.");
    return result;
  };
  if (!isPanelPage) return run();
  return runWithPanelLoader('Loading...', run, 950);
}

async function handleSubmit(event,work) {
  event.preventDefault();
  const form = event.currentTarget;
  const button = event.submitter;
  if (button?.disabled) return;
  const notice = form.querySelector('[role="alert"]') || document.querySelector("#panel-notice");
  if (notice) notice.textContent="";
  if (button) button.disabled=true;
  const label = button?.textContent?.trim() || 'Submitting';
  try {
    const run = () => work(Object.fromEntries(new FormData(form)));
    if (isPanelPage) await runWithPanelLoader(label+'...', run, 1150);
    else await run();
  }
  catch (error) { if (notice) notice.textContent=error.message; }
  finally { if (button) button.disabled=false; }
}

export { app,page,escape,showDate,rupee,today,heading,action,input,select,options,badge,renderShell,api,handleSubmit,showPanelLoader,hidePanelLoader,runWithPanelLoader };
