import {api} from '/lib/ui.js';
import {placeField,mountRidePlaces} from '/lib/ride-place-picker.js';

const formatter=new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR',minimumFractionDigits:0,maximumFractionDigits:2});
const money=amount=>formatter.format(amount/100);

export function mountActiveTripDialogs(root,refresh){
  const drop=document.createElement('dialog');
  drop.className='ride-drop-dialog';
  drop.setAttribute('aria-labelledby','ride-new-drop-title');
  drop.innerHTML=`<h3 id="ride-new-drop-title">Change drop-off</h3>
    <form id="ride-new-drop-form"><input type="hidden" name="pickup">
      ${placeField('drop','New drop-off','Search address in Jaipur')}
      <p data-drop-quote role="status" hidden></p>
      <p data-dialog-error role="alert"></p>
      <div class="ride-action-row"><button class="button secondary" type="button" data-dialog-close>Back</button>
        <button class="button secondary" type="submit">Review new fare</button>
        <button class="button primary" type="button" data-apply-drop hidden>Confirm new drop</button></div>
    </form>`;
  const confirm=document.createElement('dialog');
  confirm.className='ride-completion-confirm';
  confirm.setAttribute('aria-labelledby','ride-drop-confirm-title');
  confirm.innerHTML=`<h3 id="ride-drop-confirm-title">Have you reached your drop?</h3>
    <p>Your Captain asked you to confirm arrival.</p>
    <p data-dialog-error role="alert"></p>
    <div class="ride-action-row"><button type="button" class="button secondary" data-answer="no">No, continue ride</button>
      <button type="button" class="button primary" data-answer="yes">Yes, complete ride</button></div>`;
  root.append(drop,confirm);
  const form=drop.querySelector('form');
  mountRidePlaces(form);
  const quoteLine=drop.querySelector('[data-drop-quote]');
  const apply=drop.querySelector('[data-apply-drop]');
  let rideId=null,quote=null,dropRequest=0,confirmation=null,answeredId=null,answering=false;
  function clearQuote(){
    dropRequest++;
    quote=null;
    quoteLine.hidden=true;
    apply.hidden=true;
    drop.querySelector('[data-dialog-error]').textContent='';
  }
  function action(values){return api('/api/ride-action',values);}
  function sync(ride){
    const next=ride?.status==='in_progress'&&ride.drop_confirmation_id?{id:ride.id,confirmationId:ride.drop_confirmation_id}:null;
    if(!next||next.confirmationId===answeredId){
      confirmation=null;
      if(confirm.open)confirm.close();
      if(ride?.status!=='in_progress'&&drop.open)drop.close();
      return;
    }
    if(confirmation?.confirmationId!==next.confirmationId)confirm.querySelector('[data-dialog-error]').textContent='';
    confirmation=next;
    if(!confirm.open){
      if(drop.open){drop.querySelector('.jaipur-address-search[open]')?.close();drop.close();}
      confirm.showModal();
    }
  }
  function openDrop(event){
    const button=event.target.closest('[data-edit-ride-drop]');
    if(!button||confirm.open)return;
    rideId=button.dataset.editRideDrop;
    form.reset();
    delete form.elements.drop.dataset.placeLat;
    delete form.elements.drop.dataset.placeLng;
    form.elements.drop.dispatchEvent(new Event('change',{bubbles:true}));
    clearQuote();
    if(!drop.open)drop.showModal();
  }
  root.addEventListener('click',openDrop);
  drop.querySelector('[data-dialog-close]').addEventListener('click',()=>drop.close());
  form.elements.drop.addEventListener('change',clearQuote);
  form.addEventListener('submit',async event=>{
    event.preventDefault();
    event.stopPropagation();
    const submit=event.submitter;
    clearQuote();
    const request=dropRequest;
    submit.disabled=true;
    try{
      const {placeLat,placeLng}=form.elements.drop.dataset;
      if(!placeLat||!placeLng)throw Error('Select a drop address from the search results.');
      const {quote:next}=await action({id:rideId,action:'quote_drop_change',drop:form.elements.drop.value,dropLat:Number(placeLat),dropLng:Number(placeLng)});
      if(!drop.open||request!==dropRequest)return;
      quote=next;
      quoteLine.textContent='Current fare '+money(quote.previousPaise)+' · Revised fare '+money(quote.totalPaise)+
        (quote.prepaidPaise?' · Already paid '+money(quote.prepaidPaise)+
          (quote.totalPaise<quote.prepaidPaise?' · Wallet credit on completion '+money(quote.prepaidPaise-quote.totalPaise):
            ' · Due at drop '+money(quote.totalPaise-quote.prepaidPaise)):'')+
        (quote.prepaidFloorApplied?' · The original Razorpay prepayment still applies.':'');
      quoteLine.hidden=false;
      apply.hidden=false;
    }catch(error){if(request===dropRequest)drop.querySelector('[data-dialog-error]').textContent=error.message;}
    finally{submit.disabled=false;}
  });
  apply.addEventListener('click',async()=>{
    if(!quote||apply.disabled)return;
    apply.disabled=true;
    try{
      await action({id:rideId,action:'confirm_drop_change',quoteId:quote.id});
      drop.close();
      await refresh();
    }catch(error){drop.querySelector('[data-dialog-error]').textContent=error.message;}
    finally{apply.disabled=false;}
  });
  confirm.addEventListener('cancel',event=>event.preventDefault());
  confirm.addEventListener('click',async event=>{
    const button=event.target.closest('[data-answer]');
    if(!button||!confirmation||answering)return;
    answering=true;
    const current=confirmation;
    for(const choice of confirm.querySelectorAll('button'))choice.disabled=true;
    try{
      await action({...current,action:'answer_drop_completion',answer:button.dataset.answer});
      answeredId=current.confirmationId;
      if(confirmation?.confirmationId===current.confirmationId)sync(null);
      await refresh();
    }catch(error){confirm.querySelector('[data-dialog-error]').textContent=error.message;}
    finally{
      answering=false;
      for(const choice of confirm.querySelectorAll('button'))choice.disabled=false;
    }
  });
  return {sync,destroy(){root.removeEventListener('click',openDrop);drop.remove();confirm.remove();}};
}
