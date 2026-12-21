import {api,escape as esc} from '/lib/ui.js';
const money=p=>new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR',minimumFractionDigits:0,maximumFractionDigits:2}).format(Number(p)/100);
const when=d=>new Date(d).toLocaleString('en-IN',{timeZone:'Asia/Kolkata',dateStyle:'medium',timeStyle:'short'});
const cards=items=>'<div class="mr-stats">'+items.map(([title,value])=>`<article><small>${title}</small><strong>${esc(value)}</strong></article>`).join('')+'</div>';
const table=(headers,rows)=>rows.length?`<div class="mr-scroll"><table><thead><tr>${headers.map(x=>'<th>'+x+'</th>').join('')}</tr></thead><tbody>${rows.map(row=>'<tr>'+row.map(x=>'<td>'+esc(x)+'</td>').join('')+'</tr>').join('')}</tbody></table></div>`:'<p>No records yet</p>';
export function showCash(root,admin){
 root.hidden=false;
 root.innerHTML=`<section class="mr-report"><h2>${admin?'Operations & cash':'My earnings'}</h2><form class="mr-filters"><select name="period" aria-label="Period"><option value="day">Day</option><option value="month">Month</option></select><input aria-label="Date" type="date" required name="date" value="${new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata'}).format(new Date())}"><button class="button primary">Refresh</button></form><div data-report></div></section>`;
 const filters=root.querySelector('form'),out=root.querySelector('[data-report]');
 let sequence=0;
 async function refresh(){
  const turn=++sequence;
  out.textContent='Loading…';
  try{
   const {rides,limited,stats,history,balances,live}=await api('/api/bike-finance',Object.fromEntries(new FormData(filters)));
   if(turn!==sequence)return;
   const {cash,fees,trips}=stats;
   const items=[['Cash rides',trips],['Collected',money(cash)],['Commission',money(fees)],['Net earnings',money(cash-fees)]];
   if(live)items.push(['Active now',live.live],['Searching',live.searching]);
   const details=rides.map(r=>[when(r.paid_at),r.ride_id,r.vehicle_type,...(admin?[r.name]:[]),money(r.total_paise),money(r.commission_paise),money(r.total_paise-r.commission_paise)]);
   const headers=['Date (IST)','Ride','Vehicle',...(admin?['Captain']:[]),'Cash','Fee','Net'];
   out.innerHTML=cards(items)+`<section><h3>Outstanding · all dates</h3><p>Account balance includes earlier services and adjustments.</p>`+
    (admin&&balances.length?`<form data-receive><label>Captain<select name="captain" required>${balances.map(b=>`<option value="${esc(b.id)}">${esc(b.name)} · ${esc(b.vehicle_no)} · ${money(b.due_paise)}</option>`).join('')}</select></label><label>Cash received (₹)<input type="number" name="amount" min="0.01" step="0.01" required></label><label>Receipt<input readonly name="receipt" value="MR-${crypto.randomUUID().toUpperCase()}"></label><label>Remarks<input name="remark" maxlength="300"></label><button class="button primary">Record settlement</button><p role="alert"></p></form>`:admin?'<strong>No dues</strong>':`<strong>${money(balances[0]?.due_paise||0)}</strong>`)+
    '</section><section><h3>Cash rides</h3>'+(limited?'<small>Latest 500 rows shown. Totals cover the full period.</small>':'')+table(headers,details)+
    '</section><section><h3>Latest settlements · all dates</h3>'+table(['Date',...(admin?['Captain']:[]),'Receipt','Received'],history.map(h=>[when(h.received_at),...(admin?[h.name]:[]),h.receipt,money(h.amount_paise)]))+'</section>';
   const form=out.querySelector('[data-receive]');
   if(form)form.onsubmit=async e=>{
    e.preventDefault();
    const data=Object.fromEntries(new FormData(form));
    const amount=Math.round(Number(data.amount)*100);
    if(!confirm('Record '+money(amount)+' for '+form.elements.captain.selectedOptions[0].text+'?'))return;
    e.submitter.disabled=true;
    try{await api('/api/bike-finance',{...data,amount,action:'receive'});await refresh()}
    catch(err){form.querySelector('[role=alert]').textContent=err.message;e.submitter.disabled=false}
   };
  }catch(e){out.textContent=e.message}
 }
 filters.onchange=refresh;
 filters.onsubmit=e=>{e.preventDefault();refresh()};
 refresh();
}
