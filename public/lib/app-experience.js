import {ratingOptions,ratingTags} from '/lib/rating-feedback.js';
import {api,escape,rupee} from '/lib/ui.js';

const safe=v=>escape(String(v??''));
const services={rides:'Rides',parcel:'Parcel',moves:'Moving'};
const done={rides:'completed',parcel:'delivered'};

export function mountAppExperience(role,profileRoot){
  if(!profileRoot)return;
  const historyHost=document.createElement('section');
  historyHost.className='experience-history';
  historyHost.innerHTML='<h3>History</h3><div class="experience-history-tabs" role="tablist" aria-label="Booking history"></div><div class="experience-history-list"></div>';
  const signout=profileRoot.querySelector('.profile-signout, #staff-logout');
  if(signout)signout.before(historyHost);else profileRoot.append(historyHost);
  const dialog=document.createElement('dialog');
  dialog.className='experience-popup';
  dialog.setAttribute('aria-label','MoveRoute notification');
  dialog.innerHTML='<div class="experience-popup-content"><div class="experience-popup-icon" aria-hidden="true">✓</div><h3 class="experience-popup-title"></h3><p class="experience-popup-text"></p><div class="experience-popup-extra"></div></div>';
  document.body.append(dialog);
  let currentService='rides',history=null,visibleCount=5,notificationQueue=[],currentNotification=null,loading=false,ratingKey=null,profileAlive=true,autoCloseTimer=null;
  const clearAutoClose=()=>{if(autoCloseTimer!==null)clearTimeout(autoCloseTimer);autoCloseTimer=null;};
  const markRead=async n=>{try{await api('/api/app-notification-read',{id:n.id});}catch{}};
  const popup=(title,text,extra='')=>{
    dialog.querySelector('.experience-popup-title').textContent=title;
    dialog.querySelector('.experience-popup-text').textContent=text||'';
    dialog.querySelector('.experience-popup-extra').innerHTML=extra;
    clearAutoClose();
    if(!dialog.open){if(ratingKey)dialog.showModal();else dialog.show();}
    if(!ratingKey)autoCloseTimer=setTimeout(()=>close(),5000);
  };
  const bookingRating=(service,bookingId,reviewed)=>{
    if(dialog.open)dialog.close();
    ratingKey={service,bookingId};
    const message=role==='picker'?'Rate customer':'Rate Captain';
    popup(message,'How was the experience?',`<form class="experience-rating-form">
      <div class="experience-rating-stars" role="radiogroup" aria-label="Rating">${[5,4,3,2,1].map(n=>`<label><input type="radio" name="rating" value="${n}" ${n===5?'checked':''}><span>${n} ★</span></label>`).join('')}</div>
      ${service==='rides'?ratingOptions(role):''}
      <label>Optional feedback<input name="comment" maxlength="400" placeholder="Add a comment"></label>
      <p class="experience-rating-error" role="alert"></p>
      <button type="submit" class="button primary">Submit rating</button>
    </form>`);
  };
  const maybeShow=()=>{
    if(dialog.open||!notificationQueue.length||!profileAlive)return;
    currentNotification=notificationQueue.shift();
    const n=currentNotification;
    const isDone=n.service==='rides'?n.event_type==='payment_collected':n.event_type===done[n.service];
    popup(n.title,n.body||'',isDone?'<button class="button secondary experience-rate-now" type="button">Rate now</button>':'');
  };
  const close=async()=>{
    clearAutoClose();
    if(dialog.open)dialog.close();
    if(currentNotification){const n=currentNotification;currentNotification=null;await markRead(n);}
    ratingKey=null;
    maybeShow();
  };
  document.addEventListener('pointerdown',e=>{if(currentNotification&&!ratingKey&&dialog.open&&!dialog.contains(e.target))close();},true);
  dialog.addEventListener('cancel',e=>{e.preventDefault();close();});
  dialog.addEventListener('click',e=>{
    const button=e.target.closest('.experience-rate-now');
    if(button&&currentNotification){const n=currentNotification;bookingRating(n.service,n.booking_id);}
  });
  dialog.addEventListener('submit',async e=>{
    const form=e.target.closest('.experience-rating-form');
    if(!form)return;
    e.preventDefault();
    if(!ratingKey)return;
    const error=form.querySelector('.experience-rating-error');
    const data=Object.fromEntries(new FormData(form));
    const button=form.querySelector('[type="submit"]');
    button.disabled=true;
    try{
      const {service,bookingId}=ratingKey;
      if(role==='picker')await api('/api/app-peer-rating',{service,bookingId,rating:Number(data.rating),comment:data.comment||'',feedbackTags:ratingTags(role,new FormData(form).getAll('feedbackTags'))});
      else await api(service==='rides'?'/api/ride-action':'/api/parcel-action',{id:bookingId,action:'rate',rating:Number(data.rating),comment:data.comment||'',feedbackTags:ratingTags(role,new FormData(form).getAll('feedbackTags'))});
      await loadHistory();
      await close();
    }catch(err){error.textContent=err.message;button.disabled=false;}
  });
  const shown=new Set();
  async function poll(){
    if(!profileAlive||document.hidden||loading)return;
    loading=true;
    try{
      const feed=await api('/api/app-notifications');
      for(const n of feed.notifications||[]){if(!shown.has(n.id)){shown.add(n.id);notificationQueue.push(n);}}
      maybeShow();
    }catch{}finally{loading=false;}
  }
  function drawHistory(){
    if(!history)return;
    historyHost.querySelector('.experience-history-tabs').innerHTML=Object.keys(services).map(service=>`<button class="experience-history-tab ${service===currentService?'selected':''}" data-history-tab="${service}" type="button" aria-current="${service===currentService?'page':'false'}">${services[service]} <small>${history[service]?.length||0}</small></button>`).join('');
    const items=history[currentService]||[];
    historyHost.querySelector('.experience-history-list').innerHTML=items.slice(0,visibleCount).map(item=>{
      const finished=currentService!=='moves'&&item.status===done[currentService]&&(currentService!=='rides'||item.rating_ready!==false);
      const rated=role==='picker'?item.captain_rated:item.customer_rated;
      return `<article class="experience-history-item"><div class="experience-history-row"><strong>${safe(item.pickup)} → ${safe(item.destination)}</strong><span>${safe(item.status.replaceAll('_',' '))}</span></div><div class="experience-history-meta"><span>${safe(new Date(item.created_at).toLocaleDateString('en-IN'))}</span><span>${currentService!=='moves'?rupee(item.fare):item.fare?rupee(item.fare):''}</span></div>${finished&&!rated?`<button type="button" class="button secondary experience-history-rate" data-rate-service="${currentService}" data-rate-id="${safe(item.id)}">Rate ${role==='picker'?'customer':'Captain'}</button>`:''}</article>`;
    }).join('')||'<p class="experience-empty">No history yet.</p>';
    if(items.length>visibleCount)historyHost.querySelector('.experience-history-list').insertAdjacentHTML('beforeend','<button class="button secondary experience-more" type="button">Show more</button>');
  }
  async function loadHistory(){
    const result=await api('/api/app-history');
    history=result.history;drawHistory();
  }
  historyHost.addEventListener('click',e=>{
    const tab=e.target.closest('[data-history-tab]');
    if(tab){currentService=tab.dataset.historyTab;visibleCount=5;drawHistory();return;}
    if(e.target.closest('.experience-more')){visibleCount+=5;drawHistory();return;}
    const rating=e.target.closest('[data-rate-id]');
    if(rating)bookingRating(rating.dataset.rateService,rating.dataset.rateId);
  });
  const updateHistory=()=>{if(!profileRoot.hidden)loadHistory().catch(()=>{});};
  const onPaymentCollected=e=>{
    if(role==='picker'&&e.detail?.id){
      currentNotification=null;
      bookingRating('rides',e.detail.id);
      loadHistory().catch(()=>{});
    }
  };
  window.addEventListener('moveroute:payment-collected',onPaymentCollected);
  const timer=setInterval(()=>{poll();updateHistory();},7000);
  const cleanup=()=>{profileAlive=false;clearAutoClose();clearInterval(timer);window.removeEventListener('moveroute:payment-collected',onPaymentCollected);dialog.remove();};
  window.addEventListener('pagehide',cleanup,{once:true});
  poll();loadHistory().catch(()=>{});
  return {refreshHistory:loadHistory,stop:cleanup};
}
