let pending=null;

export async function getCaptainPhotoStatus(){
  const response=await fetch('/api/captain-live-check',{credentials:'same-origin',cache:'no-store'});
  const state=await response.json().catch(()=>({}));
  if(!response.ok)throw Error(state.error||'Could not check Captain photo');
  return state;
}

export async function requireCaptainPhoto(force=false){
  if(pending)return pending;
  const state=await getCaptainPhotoStatus();
  if(state.verified&&!force)return true;
  if(pending)return pending;
  if(!navigator.mediaDevices?.getUserMedia)throw Error('Live camera is unavailable. Open MoveRoute over HTTPS with camera access.');
  if(!document.querySelector('link[href="/captain-live-photo.css"]')){
    const style=document.createElement('link');
    style.rel='stylesheet';style.href='/captain-live-photo.css';
    document.head.append(style);
  }
  pending=new Promise((resolve,reject)=>{
    const modal=document.createElement('dialog');
    modal.className='mr-live-dialog';
    modal.setAttribute('aria-labelledby','captain-live-title');
    modal.innerHTML='<div class="mr-live-card"><h3 id="captain-live-title">Daily live photo</h3><video autoplay muted playsinline aria-label="Front camera preview"></video><canvas hidden aria-label="Captured live photo"></canvas><p role="status">Opening front camera…</p><div class="mr-live-actions"><button type="button" data-close>Cancel</button><button type="button" data-capture disabled>Capture photo</button><button type="button" data-save hidden>Verify photo</button></div></div>';
    document.body.append(modal);
    const video=modal.querySelector('video'),canvas=modal.querySelector('canvas'),message=modal.querySelector('[role=status]');
    const capture=modal.querySelector('[data-capture]'),save=modal.querySelector('[data-save]');
    let stream=null,photo=null,closed=false,opening=false;
    function stop(){stream?.getTracks().forEach(track=>track.stop());stream=null;video.srcObject=null;}
    function finish(error){
      if(closed)return;
      closed=true;
      stop();
      window.removeEventListener('pagehide',leave);
      modal.close();
      modal.remove();
      pending=null;
      if(error)reject(error);else resolve(true);
    }
    const leave=()=>finish(Error('Camera closed.'));
    async function open(){
      if(opening)return;
      opening=true;
      photo=null;
      capture.disabled=true;
      capture.textContent='Capture photo';
      save.hidden=true;canvas.hidden=true;video.hidden=false;
      message.textContent='Opening front camera…';
      try{
        const next=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'user'}},audio:false});
        if(closed){next.getTracks().forEach(track=>track.stop());return;}
        stream=next;
        video.srcObject=stream;
        await video.play();
        capture.disabled=false;
        message.textContent='Centre your face and capture the photo.';
      }catch{
        stop();
        message.textContent='Camera unavailable. Allow camera access and try again.';
        capture.textContent='Retry camera';capture.disabled=false;
      }finally{opening=false;}
    }
    modal.querySelector('[data-close]').addEventListener('click',leave);
    modal.addEventListener('cancel',event=>{event.preventDefault();leave();});
    window.addEventListener('pagehide',leave,{once:true});
    capture.addEventListener('click',()=>{
      if(!stream||photo){void open();return;}
      if(!video.videoWidth)return;
      const scale=Math.min(1,900/Math.max(video.videoWidth,video.videoHeight));
      canvas.width=Math.round(video.videoWidth*scale);canvas.height=Math.round(video.videoHeight*scale);
      canvas.getContext('2d').drawImage(video,0,0,canvas.width,canvas.height);
      capture.disabled=true;
      canvas.toBlob(blob=>{
        if(closed)return;
        capture.disabled=false;
        if(!blob||blob.size<2000||blob.size>1_000_000){message.textContent='Could not capture a clear photo. Try again.';return;}
        photo=blob;
        stop();
        video.hidden=true;canvas.hidden=false;save.hidden=false;
        capture.textContent='Retake';
        message.textContent='Check your photo before saving.';
      },'image/jpeg',.8);
    });
    save.addEventListener('click',async()=>{
      if(!photo)return;
      capture.disabled=true;save.disabled=true;message.textContent='Saving photo…';
      try{
        const body=new FormData();body.append('photo',photo,'daily-captain-photo.jpg');
        const response=await fetch('/api/captain-live-check',{method:'POST',credentials:'same-origin',body});
        const data=await response.json().catch(()=>({}));
        if(!response.ok)throw Error(data.error||'Could not save photo');
        finish();
      }catch(error){message.textContent=error.message;capture.disabled=false;save.disabled=false;}
    });
    modal.showModal();
    void open();
  });
  return pending;
}
