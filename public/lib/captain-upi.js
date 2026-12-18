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
  const history=profile.querySelector('.experience-history');
  if(history)history.before(host);
  else{const signout=profile.querySelector('#staff-logout');if(signout)signout.before(host);else profile.append(host);}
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
