import {api} from '/lib/ui.js';
import {appPage,pageButton} from '/lib/app-pages.js';

export function mountCaptainUpiProfile(profile){
  if(!profile)return;
  const host=document.createElement('section');
  host.className='captain-upi-profile';
  host.innerHTML=pageButton('receive-upi','Receive UPI')+appPage('receive-upi','Receive UPI',`<form class="captain-upi-form">
      <label>UPI ID<input name="upiId" maxlength="100" placeholder="name@bank" autocomplete="off" required></label>
      <label>QR code<input name="qrFile" type="file" accept="image/png,image/jpeg,image/webp" aria-label="Upload UPI QR code"></label>
      <img class="captain-upi-preview" alt="Saved QR code" hidden>
      <button class="button primary" type="submit">Save UPI details</button>
      <p class="captain-upi-feedback" role="status"></p>
    </form>`);
  profile.querySelector('#captain-profile-menu').before(host);
  const form=host.querySelector('form');
  const msg=host.querySelector('.captain-upi-feedback');
  const preview=host.querySelector('.captain-upi-preview');
  async function refresh(){
    try{
      const info=await api('/api/captain-upi');
      if(document.activeElement!==form.elements.upiId)form.elements.upiId.value=info.upiId||'';
      preview.hidden=!info.hasQr;
      if(info.hasQr)preview.src='/api/captain-upi?image=1&v='+Date.now();
    }catch(err){msg.textContent=err.message;}
  }
  form.addEventListener('submit',async e=>{
    e.preventDefault();
    const button=form.querySelector('[type="submit"]');
    if(button.disabled)return;
    button.disabled=true;
    msg.textContent='';
    try{
      const file=form.elements.qrFile.files?.[0];
      if(file&&(!['image/png','image/jpeg','image/webp'].includes(file.type)||file.size>1000000||!file.size))throw new Error('Choose PNG/JPG/WebP QR under 1 MB.');
      let base64='';
      if(file)base64=await new Promise((resolve,reject)=>{
        const reader=new FileReader();
        reader.onload=()=>resolve(String(reader.result).split(',')[1]);
        reader.onerror=()=>reject(new Error('Unable to read QR image.'));
        reader.readAsDataURL(file);
      });
      await api('/api/captain-upi',{upiId:form.elements.upiId.value.trim(),qrMime:file?.type||'',qrBase64:base64});
      form.elements.qrFile.value='';
      msg.textContent='UPI details saved.';
      await refresh();
    }catch(err){msg.textContent=err.message;}
    finally{button.disabled=false;}
  });
  refresh();
  return {refresh};
}

// Ride collection is separate from the profile editor and from Razorpay.
// Selecting UPI shows the authenticated Captain's uploaded QR; it never
// marks a ride paid. The Captain must confirm receipt on the payment form.
export function mountCaptainRidePayment(root,view){
  const drafts=new Map();
  const dialog=document.createElement('dialog');
  dialog.className='ride-upi-dialog ride-direct-upi-dialog';
  dialog.setAttribute('aria-label','Captain UPI QR code');
  dialog.innerHTML='<div class="ride-upi-popup"><button type="button" class="ride-upi-close" aria-label="Close QR code">×</button><img class="ride-upi-qr" alt="Captain UPI QR code"><p class="ride-upi-id"></p></div>';
  document.body.append(dialog);
  const qr=dialog.querySelector('.ride-upi-qr'),upiId=dialog.querySelector('.ride-upi-id');
  let activeRequest=null,shownRide=null,objectUrl=null,destroyed=false;
  const forms=()=>[...view.querySelectorAll('.ride-payment-form')];
  const currentForm=id=>forms().find(form=>form.dataset.id===id);
  function releaseImage(){
    qr.removeAttribute('src');
    upiId.textContent='';
    if(objectUrl)URL.revokeObjectURL(objectUrl);
    objectUrl=null;
  }
  function closeQr(){
    shownRide=null;
    if(dialog.open)dialog.close();
    releaseImage();
  }
  function cancelRequest(){
    if(activeRequest){activeRequest.controller.abort();activeRequest=null;}
  }
  function paint(form){
    const draft=drafts.get(form.dataset.id),method=draft?.method||'';
    form.elements.paymentMethod.value=method;
    const submit=form.querySelector('[type="submit"]');
    submit.disabled=!method||(method==='upi'&&!draft.ready);
    const feedback=form.querySelector('.ride-code-feedback');
    if(draft?.message&&feedback)feedback.textContent=draft.message;
  }
  function sync(){
    const present=new Set(forms().map(form=>form.dataset.id));
    if(activeRequest&&!present.has(activeRequest.id))cancelRequest();
    if(shownRide&&!present.has(shownRide))closeQr();
    for(const id of drafts.keys())if(!present.has(id))drafts.delete(id);
    for(const form of forms())paint(form);
  }
  function clear(id){
    if(activeRequest?.id===id)cancelRequest();
    if(shownRide===id)closeQr();
    drafts.delete(id);
  }
  async function showQr(id){
    if(destroyed||activeRequest?.id===id||(dialog.open&&shownRide===id))return;
    cancelRequest();
    closeQr();
    const draft=drafts.get(id);
    if(draft?.method!=='upi')return;
    const request={id,controller:new AbortController()};
    const options={credentials:'same-origin',cache:'no-store',signal:request.controller.signal};
    const timeout=setTimeout(()=>request.controller.abort(),12000);
    activeRequest=request;
    draft.ready=false;
    draft.message='Loading QR…';
    const form=currentForm(id);
    if(form)paint(form);
    let pendingUrl=null;
    const stillCurrent=()=>!destroyed&&activeRequest===request&&drafts.get(id)===draft&&draft.method==='upi'&&Boolean(currentForm(id));
    try{
      const response=await fetch('/api/captain-upi',options);
      const info=await response.json();
      if(!response.ok)throw Error(info.error||'UPI details unavailable.');
      if(!info.upiId||!info.hasQr)throw Error('Save your UPI ID and QR code in Profile first.');
      const picture=await fetch('/api/captain-upi?image=1',options);
      if(!picture.ok)throw Error('Saved QR code could not load. Try again.');
      const blob=await picture.blob();
      if(!['image/png','image/jpeg','image/webp'].includes(blob.type)||!blob.size)throw Error('Saved QR code is invalid. Upload it again in Profile.');
      pendingUrl=URL.createObjectURL(blob);
      const decoded=new Image();
      decoded.src=pendingUrl;
      await decoded.decode();
      if(!stillCurrent())return;
      if(request.controller.signal.aborted)throw Error('QR request timed out.');
      objectUrl=pendingUrl;pendingUrl=null;
      qr.src=objectUrl;
      upiId.textContent=info.upiId;
      shownRide=id;
      dialog.showModal();
      draft.ready=true;
      draft.message='';
      const latest=currentForm(id);
      if(latest){
        latest.querySelector('.ride-code-feedback').textContent='';
        paint(latest);
      }
    }catch(error){
      if(!stillCurrent())return;
      draft.method='';draft.ready=false;
      draft.message=request.controller.signal.aborted?'QR request timed out. Try UPI again.':error.message;
      const latest=currentForm(id);
      if(latest)paint(latest);
    }finally{
      clearTimeout(timeout);
      if(pendingUrl)URL.revokeObjectURL(pendingUrl);
      if(activeRequest===request)activeRequest=null;
    }
  }
  function select(event){
    const field=event.target.closest('.ride-payment-form input[name="paymentMethod"]');
    if(!field?.checked)return;
    const form=field.form,id=form.dataset.id;
    const previous=drafts.get(id);
    if(field.value==='cash'){
      if(activeRequest?.id===id)cancelRequest();
      if(shownRide===id)closeQr();
      drafts.set(id,{method:'cash',ready:true,message:''});
      form.querySelector('.ride-code-feedback').textContent='';
      paint(form);
    }else if(field.value==='upi'){
      if(previous?.method!=='upi')drafts.set(id,{method:'upi',ready:false,message:''});
      void showQr(id);
    }
  }
  root.addEventListener('click',select);
  root.addEventListener('change',select);
  dialog.querySelector('.ride-upi-close').addEventListener('click',closeQr);
  dialog.addEventListener('cancel',event=>{event.preventDefault();closeQr();});
  dialog.addEventListener('click',event=>{if(event.target===dialog)closeQr();});
  return {sync,clear,
    validate(form,method){
      const draft=drafts.get(form.dataset.id);
      if(!['cash','upi'].includes(method)||draft?.method!==method)throw Error('Choose Cash or UPI.');
      if(method==='upi'&&!draft.ready)throw Error('Open your saved QR code before confirming UPI payment.');
    },
    destroy(){
      destroyed=true;cancelRequest();closeQr();dialog.remove();drafts.clear();
      root.removeEventListener('click',select);root.removeEventListener('change',select);
    }
  };
}
