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
    document.body.dataset.mrPanel=page.slice(1);
    app.innerHTML = '<header class="panel-bar"><div class="wrap panel-bar-inner">'+brand+'</div></header><main id="content" class="panel-body">'+content+'</main>';
    app.querySelector('.brand')?.setAttribute('href',page);
    ensurePanelLoader();
    if (!globalThis.__moveRoutePanelSplashShown) {
      globalThis.__moveRoutePanelSplashShown = true;
      playBrandAnimation(3000);
    }
    return;
  }
  const links = [["/","Home"],["/services","Services"],["/estimate","Moving Estimate"],["/track","Track Move"]];
  const nav = links.map(([href,label])=>'<a href="'+href+'"'+(page===href?' aria-current="page"':'')+'>'+label+'</a>').join("");
  app.innerHTML = '<header class="topbar"><div class="wrap top-inner">'+brand+'<button class="menu button secondary" aria-expanded="false" aria-controls="public-nav">Menu</button><nav id="public-nav" aria-label="Main navigation">'+nav+action("Book a Survey","/survey")+'</nav></div></header><main id="content">'+content+'</main><footer class="footer"><div class="wrap footer-inner"><div>'+brand+'<p>Plan, book and track your move.</p><p><a href="/privacy">Privacy policy</a> · <a href="/delete-account">Delete account</a></p></div></div></footer>';
  const menu = app.querySelector(".menu");
  menu.addEventListener("click",()=>{
    const open=menu.getAttribute("aria-expanded")==="true";
    menu.setAttribute("aria-expanded",String(!open));
    app.querySelector("#public-nav").classList.toggle("open",!open);
  });
}

// A one-shot logo animation must never wait for a network request to finish.
// Each invocation ends independently after a fixed duration and cannot trap the UI.
let splashTimer = null;
let splashSequence = 0;
function ensurePanelLoader(){
  if (document.querySelector('#panel-loader')) return;
  document.body.insertAdjacentHTML('beforeend',
    '<div id="panel-loader" class="panel-loader" aria-hidden="true">'+
      '<img class="panel-reveal-animation" alt="MoveRoute" src="/moveroute-reveal-transparent.webp" />'+
    '</div>'
  );
}

function playBrandAnimation(duration=2400){
  if (!isPanelPage) return;
  ensurePanelLoader();
  const loader = document.querySelector('#panel-loader');
  const animation = loader.querySelector('.panel-reveal-animation');
  // Reload the actual GIF file so every invocation starts at frame one.
  animation.src = '/moveroute-reveal-transparent.webp?run=' + (++splashSequence);
  if (splashTimer !== null) clearTimeout(splashTimer);
  const sequence = splashSequence;
  loader.classList.remove('visible');
  // Reflow restarts animation only when explicitly requested (panel open, account mode change, submit).
  void loader.offsetWidth;
  loader.classList.add('visible');
  loader.setAttribute('aria-hidden','false');
  splashTimer = setTimeout(() => {
    if (sequence !== splashSequence) return;
    loader.classList.remove('visible');
    loader.setAttribute('aria-hidden','true');
    splashTimer = null;
  }, Math.max(800, Math.min(3200, duration)));
}

async function api(url,body) {
  const run = async () => {
    const res = await fetch(url,body===undefined?{}:{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});
    const result = await res.json().catch(()=>({}));
    if (!res.ok) throw new Error(result.error || "Something went wrong. Please try again.");
    return result;
  };
  return run();
}

async function handleSubmit(event,work) {
  event.preventDefault();
  const form = event.target instanceof HTMLFormElement ? event.target : event.currentTarget;
  const button = event.submitter;
  if (button?.disabled) return;
  const notice = form.querySelector('[role="alert"]') || document.querySelector("#panel-notice");
  if (notice) notice.textContent="";
  if (button) button.disabled=true;
  if (isPanelPage) playBrandAnimation(3000);
  try { await work(Object.fromEntries(new FormData(form))); }
  catch (error) { if (notice) notice.textContent=error.message; }
  finally { if (button) button.disabled=false; }
}

export { app,page,escape,showDate,rupee,today,heading,action,input,select,options,badge,renderShell,api,handleSubmit,playBrandAnimation };
