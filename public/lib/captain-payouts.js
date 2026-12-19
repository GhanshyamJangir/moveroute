import {api,escape} from '/lib/ui.js';

export const money=paise=>new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR'}).format(Number(paise)/100);
export const signedMoney=paise=>Number(paise)===0?money(0):(paise<0?'−':'+')+money(Math.abs(paise));
const date=value=>new Date(value).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'});
const masked=lastFour=>'•••• '+escape(lastFour);
const payoutStatus={requested:'Awaiting approval',approved:'Approved · transfer pending',paid:'Paid',rejected:'Closed',reversed:'Returned to wallet'};
const idAttrs=(action,id)=>`data-payout-action="${action}" data-id="${escape(id)}"`;
const formButton=(label,type='secondary')=>`<button class="button ${type}">${label}</button>`;
const statusSlot='<p data-payout-message role="status" aria-live="polite"></p>';
const refInput=label=>`<label>${label}<input name="reference" required minlength="6" maxlength="64" autocomplete="off"></label>`;
const amountInput=(label,maximum,prefill='')=>`<label>${label}<input name="amount" inputmode="decimal" type="number" min="0.01" max="${(maximum/100).toFixed(2)}" step="0.01" value="${prefill}" required></label>`;
const openStatuses=['requested','approved'];

export function renderCaptainCashout(data){
  if(!data)return statusSlot+'<p>Withdrawals are temporarily unavailable.</p><button type="button" class="button secondary" data-wallet-retry>Try again</button>';
  const {bank,payouts,withdrawablePaise,reservedPaise,pendingSettlementPaise}=data;
  const open=payouts.find(p=>openStatuses.includes(p.status));
  const bankDetails=bank?`<p>${escape(bank.holder)} · ${masked(bank.last_four)} · ${escape(bank.ifsc)}<br>${bank.verified_at?'Verified':({pending:'Waiting for RazorpayX',submitting:'Verification requested',manual_review:'Main verification needed'}[bank.validation_status]||'Awaiting verification')}</p>`:'<p>Add the bank account where you want to receive withdrawals.</p>';
  const bankForm=!open&&data.bankSetupAvailable?`<details class="wallet-pass"><summary>${bank?'Change bank account':'Add bank account'}</summary>
    <form class="mr-payout-form" data-cashout-action="save-bank">
      <label>Account holder<input name="holder" required maxlength="120" autocomplete="off"></label>
      <label>IFSC<input name="ifsc" required maxlength="11" autocapitalize="characters" autocomplete="off"></label>
      <label>Account number<input type="password" name="account" required inputmode="numeric" minlength="8" maxlength="20" autocomplete="new-password"></label>
      <label>Confirm account number<input type="password" name="confirmAccount" required inputmode="numeric" minlength="8" maxlength="20" autocomplete="new-password"></label>
      ${data.automaticBankVerification?'<input type="hidden" name="autoVerify" value="yes"><p>Save and verify shares your bank details with RazorpayX for verification.</p>':''}
      ${formButton(data.automaticBankVerification?'Save and verify':'Save for verification')}
    </form></details>`:'';
  const verifyForm=data.automaticBankVerification&&bank&&!bank.verified_at&&(!bank.validation_status||bank.validation_status==='pending')?
    `<form class="mr-payout-form" data-cashout-action="verify-bank">
      <input type="hidden" name="version" value="${escape(bank.version)}">
      ${!bank.validation_status?'<p>Verify with bank shares your bank details with RazorpayX.</p>':''}
      ${formButton(bank.validation_status==='pending'?'Check verification status':'Verify with bank')}
    </form>`:'';
  return `${statusSlot}
    <p class="wallet-balance"><span>Available to withdraw</span><strong>${money(withdrawablePaise)}</strong></p>
    ${pendingSettlementPaise?'<p>Awaiting bank settlement · '+money(pendingSettlementPaise)+'</p>':''}
    ${reservedPaise?'<p>Reserved for withdrawal · '+money(reservedPaise)+'</p>':''}
    <h3>Bank account</h3>${bankDetails}${verifyForm}${bankForm}
    ${!data.withdrawalEnabled?'<p>Bank withdrawals are temporarily unavailable.</p>':''}
    ${data.withdrawalEnabled&&bank?.verified_at&&!open&&withdrawablePaise>0?`<form class="mr-payout-form" data-cashout-action="withdraw">
      ${amountInput('Withdrawal amount (₹)',withdrawablePaise)}${formButton('Request withdrawal','primary')}
    </form>`:''}
    <h3>Withdrawal history</h3>
    <ul class="wallet-entries">${payouts.map(p=>`<li><span><strong>${payoutStatus[p.status]}</strong>
      <small>${date(p.created_at)} · ${masked(p.bank_last_four)}</small>
      ${p.utr?`<small>UTR ${escape(p.utr)}</small>`:''}
      ${p.reversal_reference?`<small>Return ref ${escape(p.reversal_reference)}</small>`:''}
      ${p.reason?`<small>${escape(p.reason)}</small>`:''}
      ${p.status==='requested'?`<form data-cashout-action="cancel" data-id="${escape(p.id)}">${formButton('Cancel request')}</form>`:''}
      </span><strong>${money(p.amount_paise)}</strong></li>`).join('')||'<li>No withdrawals yet.</li>'}</ul>`;
}

export function bindCaptainCashout(host,refresh){
  let busy=false;
  host.addEventListener('submit',async event=>{
    const form=event.target.closest('[data-cashout-action]');
    if(!form)return;
    event.preventDefault();
    if(busy)return;
    const {cashoutAction:action,id}=form.dataset;
    const data=Object.fromEntries(new FormData(form));
    if(action==='withdraw'&&!window.confirm('Send this withdrawal request to Main?'))return;
    if(action==='cancel'&&!window.confirm('Cancel this withdrawal request?'))return;
    const button=event.submitter;
    if(button)button.disabled=true;
    busy=true;
    const body={action,...data,id};
    if(action==='withdraw'){
      form.dataset.id||=crypto.randomUUID();
      body.id=form.dataset.id;
      body.amountPaise=Math.round(Number(data.amount)*100);
    }
    try{
      const result=await api('/api/captain-cashout',body);
      await refresh();
      const status=host.querySelector('[data-payout-message]');
      if(status)status.textContent={withdraw:'Withdrawal requested.',cancel:'Withdrawal cancelled.', 'save-bank':null,'verify-bank':null}[action]||
        ({verified:'Bank account verified.',pending:'Verification pending. Check status again shortly.',
          manual_review:'Bank could not verify these details automatically. Main can review them.'}[result.verification]||
          'Bank details are awaiting verification.');
    }catch(error){
      const status=host.querySelector('[data-payout-message]');
      if(status)status.textContent=error.message;
    }finally{
      busy=false;
      if(button?.isConnected)button.disabled=false;
    }
  });
}

export function mountAdminPayouts(host){
  let busy=false;
  let generation=0;
  const refresh=async(message='')=>{
    const current=++generation;
    try{
      const {source,banks,earnings,payouts,dues,bankSetupAvailable}=await api('/api/admin-payouts');
      if(current!==generation)return;
      host.innerHTML=`<div class="section-title"><h2>Payouts</h2><button type="button" class="button secondary" data-payout-refresh>Refresh</button></div>${statusSlot}
        ${bankSetupAvailable?'':'<p>Configure the payout data key to verify bank accounts and approve withdrawals.</p>'}
        <section class="card"><h3>Main funding bank</h3>
          <form class="mr-payout-form" data-payout-action="save-source">
            <label>Bank account label<input name="label" value="${escape(source?.label)}" maxlength="80" placeholder="MoveRoute business bank" required></label>
            <label>Last four digits<input name="lastFour" value="${escape(source?.last_four)}" inputmode="numeric" pattern="[0-9]{4}" maxlength="4" required></label>
            ${formButton('Save funding bank')}
          </form>
        </section>
        <h3>Withdrawal requests</h3>
        ${payouts.some(p=>p.status==='requested')?'<button class="button secondary" type="button" data-payout-action="approve-batch">Approve selected withdrawals</button>':''}
        <div class="admin-account-grid">${payouts.map(renderAdminPayout).join('')||'<p>No withdrawal requests.</p>'}</div>
        <h3>Captain bank verification</h3>
        <div class="admin-account-grid">${banks.map(bank=>`<article class="card">
          <strong>${escape(bank.name)}</strong><p>${escape(bank.holder)} · ${masked(bank.last_four)} · ${escape(bank.ifsc)}</p>
          ${bankSetupAvailable?`<button type="button" class="button secondary" ${idAttrs('review-bank',bank.captain_id)} data-version="${escape(bank.version)}">Show bank account</button>
          <p data-payout-bank hidden></p>
          <form hidden ${idAttrs('verify-bank',bank.captain_id)} data-version="${escape(bank.version)}">
            <p>Verify the beneficiary with your bank before approving.</p>
            <label>Confirm last four digits<input name="confirmLastFour" inputmode="numeric" pattern="[0-9]{4}" maxlength="4" required></label>
            ${formButton('Mark bank verified')}
          </form>`:''}</article>`).join('')||'<p>No bank accounts awaiting review.</p>'}</div>
        <h3>Reconcile online earnings</h3>
        <p>Confirm the related payment has reached the Main bank before releasing earnings for withdrawal.</p>
        ${earnings.some(row=>row.payment_id)?`<form class="mr-payout-form" data-payout-action="settle-batch">
          ${refInput('Shared bank settlement reference')}${formButton('Mark selected earnings settled')}
          <small>Select only payments covered by this bank settlement.</small></form>`:''}
        <div class="admin-account-grid">${earnings.map(row=>`<article class="card"><strong>${escape(row.name)} · ${money(row.amount_paise)}</strong>
          ${row.payment_id?`<label class="mr-payout-check"><input type="checkbox" data-earnings-selection value="${escape(row.id)}"> Select for settlement batch</label>`:''}
          <p>${escape(row.reference)}${row.payment_id?' · '+escape(row.payment_id):' · Customer wallet'}<br>${date(row.created_at)}</p>
          <form ${idAttrs('clear-earnings',row.id)}>${refInput('Bank settlement reference')}${formButton('Mark earnings settled')}</form>
        </article>`).join('')||'<p>No earnings awaiting reconciliation.</p>'}</div>
        <section class="card">
          <h3>Test wallet reset</h3>
          <p>Ghanshyam Jangir · 17 December 2026 · ₹53 in test charges</p>
          <p data-test-wallet-preview role="status" hidden></p>
          <div class="ride-action-row">
            <button type="button" class="button secondary" data-payout-action="preview-test-wallet-reset">Preview reset</button>
            <button type="button" class="button primary" data-payout-action="apply-test-wallet-reset" hidden>Clear ₹53 test dues</button>
          </div>
        </section>
        <h3>Online dues payments</h3>
        <div class="admin-account-grid">${dues.map(row=>`<article class="card">
          <strong>${escape(row.name)} · ${money(row.amount_paise)}</strong>
          <small>${escape(row.payment_id)} · ${date(row.captured_at)}</small>
          ${Number(row.refunded_paise)>0?'<small>Refunded · '+money(row.refunded_paise)+'</small>':''}
        </article>`).join('')||'<p>No online dues payments yet.</p>'}</div>`;
      host.querySelector('[data-payout-message]').textContent=message;
    }catch(error){
      if(current!==generation)return;
      host.innerHTML=statusSlot+'<button type="button" class="button secondary" data-payout-refresh>Try again</button>';
      host.querySelector('[data-payout-message]').textContent=error.message;
    }
  };
  async function change(target,data={}){
    if(busy)return;
    const {payoutAction:action,id,version}=target.dataset;
    if(['settle-batch','approve-batch'].includes(action)){
      const selector=action==='settle-batch'?'[data-earnings-selection]:checked':'[data-withdrawal-selection]:checked';
      data.ids=[...host.querySelectorAll(selector)].map(input=>input.value);
      if(!data.ids.length){host.querySelector('[data-payout-message]').textContent='Select at least one entry.';return;}
    }

    const confirm={
      approve:'Approve this request for a manual bank transfer?',
      'approve-batch':'Approve selected eligible requests for bank transfer?',
      'settle-batch':'Confirm all selected payments belong to the bank settlement you entered.',
      'record-paid':'Confirm the bank transfer succeeded for this amount and UTR.',
      'record-reversal':'Confirm the money has returned to the Main bank.',
      'clear-earnings':'Confirm the related funds have reached the Main bank.',
      'apply-test-wallet-reset':'Reverse the five test charges from 17 December and clear the ₹53 test dues for Ghanshyam Jangir?'
    }[action];
    if(confirm&&!window.confirm(confirm))return;
    busy=true;
    const button=target.matches('button')?target:target.querySelector('button');
    if(button)button.disabled=true;
    const current=generation;
    const status=host.querySelector('[data-payout-message]');
    status.textContent='';
    try{
      const result=await api('/api/admin-payouts',{action,id,version,...data});
      if(current!==generation)return;
      if(action==='preview-test-wallet-reset'||action==='apply-test-wallet-reset'){
        const preview=host.querySelector('[data-test-wallet-preview]');
        const apply=host.querySelector('[data-payout-action="apply-test-wallet-reset"]');
        preview.hidden=false;
        apply.hidden=Boolean(result.alreadyApplied||result.applied);
        if(result.alreadyApplied)preview.textContent='Already applied. Current balance '+money(result.balancePaise)+'.';
        else if(result.applied)preview.textContent='Test dues cleared. New balance '+money(result.afterPaise)+'.';
        else preview.textContent=result.captain+' · Balance '+money(result.beforePaise)+
          ' · Ride fee reversal '+money(result.rideFeeCreditPaise)+' · Ride Pass reversal '+
          money(result.ridePassCreditPaise)+' · New balance '+money(result.afterPaise)+'.';
      }else if(result.account){
        const article=target.closest('article');
        const bank=article.querySelector('[data-payout-bank]');
        bank.textContent='Account number '+result.account;
        bank.hidden=false;
        article.querySelector('form[data-payout-action="verify-bank"]')?.removeAttribute('hidden');
      }else await refresh(action==='approve-batch'?`${result.count} approved · ${result.skipped} still need review.`:
        action==='settle-batch'?`${result.count} earnings marked settled.`:'Saved.');
    }catch(error){
      status.textContent=error.message;
      status.scrollIntoView({block:'nearest'});
    }finally{
      busy=false;
      if(button?.isConnected)button.disabled=false;
    }
  }
  host.addEventListener('click',event=>{
    if(event.target.closest('[data-payout-refresh]')&&!busy){void refresh();return;}
    const button=event.target.closest('button[data-payout-action]');
    if(button)void change(button);
  });
  host.addEventListener('submit',event=>{
    const form=event.target.closest('form[data-payout-action]');
    if(!form)return;
    event.preventDefault();
    const data=Object.fromEntries(new FormData(form));
    if(data.amount)data.amountPaise=Math.round(Number(data.amount)*100);
    if(data.noTransfer)data.noTransfer=true;
    void change(form,data);
  });
  return {refresh,clear(){generation++;host.replaceChildren();}};
}

function renderAdminPayout(p){
  const status=payoutStatus[p.status];
  return `<article class="card"><strong>${escape(p.name)} · ${money(p.amount_paise)}</strong>
    <p>${status} · ${date(p.created_at)}<br>${escape(p.bank_holder)} · ${masked(p.bank_last_four)} · ${escape(p.bank_ifsc)}</p>
    ${p.source_label?`<p>Pay from ${escape(p.source_label)} · ${masked(p.source_last_four)}</p>`:''}
    ${p.utr?`<p>UTR ${escape(p.utr)}</p>`:''}
    ${p.reversal_reference?`<p>Return ref ${escape(p.reversal_reference)}</p>`:''}
    ${p.reason?`<p>${escape(p.reason)}</p>`:''}
    ${p.status==='requested'?`<label class="mr-payout-check"><input type="checkbox" data-withdrawal-selection value="${escape(p.id)}"> Select withdrawal</label><button type="button" class="button primary" ${idAttrs('approve',p.id)}>Approve withdrawal</button>`:''}
    ${p.status==='approved'?`<button type="button" class="button secondary" ${idAttrs('view-destination',p.id)}>Show destination</button><p data-payout-bank hidden></p>
      <form ${idAttrs('record-paid',p.id)}><p>Transfer from the Main bank. Record the UTR after the bank confirms payment.</p>
        ${amountInput('Transferred amount (₹)',Number(p.amount_paise))}
        ${refInput('Transfer UTR')}${formButton('Record payout as paid','primary')}</form>`:''}
    ${openStatuses.includes(p.status)?`<details><summary>Reject request</summary>
      <form ${idAttrs('reject',p.id)}><label>Reason<input name="reason" minlength="3" maxlength="200" required></label>
        ${p.status==='approved'?'<label class="mr-payout-check"><input type="checkbox" name="noTransfer" required> The transfer was never submitted</label>':''}
        ${formButton('Reject withdrawal')}</form></details>`:''}
    ${p.status==='paid'?`<details><summary>Record returned transfer</summary>
      <form ${idAttrs('record-reversal',p.id)}>${refInput('Bank return reference')}
        <label>Reason<input name="reason" minlength="3" maxlength="200" required></label>
        ${formButton('Return amount to wallet')}</form></details>`:''}
    </article>`;
}
