// Mobile camera upload to prove periodic presence. This is a fresh capture prompt,
// not biometric face matching or anti-spoof liveness verification.
let pending=null;
async function compressPhoto(file){
  if(file.size<=900000)return file;
  if(!('createImageBitmap' in window))throw Error('Photo too large. Use camera at lower resolution.');
  const bitmap=await createImageBitmap(file);
  const scale=Math.min(1,900/Math.max(bitmap.width,bitmap.height));
  const canvas=document.createElement('canvas');
  canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale));
  canvas.getContext('2d').drawImage(bitmap,0,0,canvas.width,canvas.height);bitmap.close?.();
  const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',.7));
  if(!blob||blob.size>1000000)throw Error('Photo too large. Please retake it.');
  return new File([blob],'daily-captain-photo.jpg',{type:'image/jpeg'});
}
export async function getCaptainPhotoStatus(){
  const response=await fetch('/api/captain-live-check',{credentials:'same-origin',cache:'no-store'});
  const state=await response.json().catch(()=>({}));
  if(!response.ok)throw Error(state.error||'Could not check Captain photo');
  return state;
}
export async function requireCaptainPhoto(){
  if(pending)return pending;
  const state=await getCaptainPhotoStatus();
  if(state.verified)return true;
  if(pending)return pending;
  if(!document.querySelector('link[href="/captain-live-photo.css"]')){
    const style=document.createElement('link');
    style.rel='stylesheet';style.href='/captain-live-photo.css';
    document.head.append(style);
  }
  pending=new Promise((resolve,reject)=>{
    const modal=document.createElement('dialog');modal.className='mr-live-dialog';
    const panel=document.createElement('div');panel.className='mr-live-card';
    const title=document.createElement('h3');title.textContent='Daily live photo';
    const note=document.createElement('p');note.textContent='Take a fresh photo to receive rides for the next 24 hours.';
    const input=document.createElement('input');input.type='file';input.accept='image/jpeg,image/png,image/webp';input.setAttribute('capture','user');input.setAttribute('aria-label','Take fresh Captain face photo');
    const msg=document.createElement('p');msg.setAttribute('role','alert');
    const actions=document.createElement('div');actions.className='mr-live-actions';
    const cancel=document.createElement('button');cancel.type='button';cancel.textContent='Not now';
    const submit=document.createElement('button');submit.type='button';submit.textContent='Verify photo';submit.disabled=true;
    actions.append(cancel,submit);panel.append(title,note,input,msg,actions);modal.append(panel);document.body.append(modal);
    const finish=(ok,error)=>{if(modal.open)modal.close();modal.remove();pending=null;ok?resolve(true):reject(error||new Error('Photo required before going Online.'));};
    input.addEventListener('change',()=>{submit.disabled=!input.files?.[0];});
    cancel.addEventListener('click',()=>finish(false));
    modal.addEventListener('cancel',e=>{e.preventDefault();finish(false);});
    submit.addEventListener('click',async()=>{
      const file=input.files?.[0];if(!file)return;
      submit.disabled=true;msg.textContent='Saving photo…';
      try{
        const prepared=await compressPhoto(file);
        const body=new FormData();body.append('photo',prepared);
        const response=await fetch('/api/captain-live-check',{method:'POST',credentials:'same-origin',body});
        const data=await response.json().catch(()=>({}));if(!response.ok)throw Error(data.error||'Could not save photo');
        finish(true);
      }catch(error){msg.textContent=error.message;submit.disabled=false;}
    });
    try{modal.showModal();}catch{finish(false,new Error('Camera dialog not supported.'));}
  });
  return pending;
}
