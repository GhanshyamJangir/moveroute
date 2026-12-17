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
  const capacitor=window.Capacitor;
  const isAndroid=capacitor?.getPlatform?.()==='android';
  const nativeCamera=isAndroid&&capacitor.isPluginAvailable?.('Camera')
    ?capacitor.Plugins?.Camera||capacitor.registerPlugin?.('Camera'):null;
  if(!document.querySelector('link[href="/captain-live-photo.css"]')){
    const style=document.createElement('link');
    style.rel='stylesheet';style.href='/captain-live-photo.css';
    document.head.append(style);
  }
  pending=new Promise((resolve,reject)=>{
    const modal=document.createElement('dialog');
    modal.className='mr-live-dialog';
    modal.setAttribute('aria-labelledby','captain-live-title');
    modal.innerHTML='<div class="mr-live-card"><h3 id="captain-live-title">Daily live photo</h3><video hidden autoplay muted playsinline aria-label="Front camera preview"></video><canvas hidden aria-label="Captured live photo"></canvas><img hidden alt="Captured Captain photo"><p role="status">Opening front camera…</p><div class="mr-live-actions"><button type="button" data-close>Cancel</button><button type="button" data-capture disabled>Capture photo</button><button type="button" data-save hidden>Verify photo</button></div></div>';
    document.body.append(modal);
    const video=modal.querySelector('video'),canvas=modal.querySelector('canvas'),message=modal.querySelector('[role=status]');
    const image=modal.querySelector('img');
    const capture=modal.querySelector('[data-capture]'),save=modal.querySelector('[data-save]');
    let stream=null,photo=null,previewUrl='',closed=false,opening=false,nativeFallback=false;
    function clearPreview(){
      if(previewUrl)URL.revokeObjectURL(previewUrl);
      previewUrl='';
      image.hidden=true;
    }
    function stop(){stream?.getTracks().forEach(track=>track.stop());stream=null;video.srcObject=null;}
    function finish(error){
      if(closed)return;
      closed=true;
      stop();
      clearPreview();
      window.removeEventListener('pagehide',leave);
      modal.close();
      modal.remove();
      pending=null;
      if(error)reject(error);else resolve(true);
    }
    const leave=()=>finish(Error('Camera closed.'));
    async function captureNativePhoto(){
      const result=await nativeCamera.getPhoto({source:'CAMERA',direction:'FRONT',resultType:'base64',quality:78,width:800,height:800,allowEditing:false,saveToGallery:false});
      if(closed)return;
      if(!result.base64String||result.base64String.length>1_334_000)throw Error('Retake a clear photo under 1 MB.');
      const bytes=Uint8Array.from(atob(result.base64String),character=>character.charCodeAt(0));
      photo=new Blob([bytes],{type:'image/jpeg'});
      previewUrl=URL.createObjectURL(photo);
      image.src=previewUrl;
      image.hidden=false;
      save.hidden=false;
      capture.textContent='Retake';
      capture.disabled=false;
      message.textContent='Check your photo before saving.';
    }
    async function open(){
      if(opening)return;
      opening=true;
      photo=null;
      clearPreview();
      capture.disabled=true;
      capture.textContent='Capture photo';
      save.hidden=true;canvas.hidden=true;video.hidden=true;
      message.textContent='Opening front camera…';
      try{
        if(nativeCamera?.getPhoto&&(nativeFallback||!navigator.mediaDevices?.getUserMedia)){
          try{
            await captureNativePhoto();
            return;
          }catch(error){
            if(closed)return;
            if(/cancel|retake|permission|denied/i.test(error.message)||!navigator.mediaDevices?.getUserMedia)throw error;
          }
        }
        if(!navigator.mediaDevices?.getUserMedia)throw Error('Live camera is unavailable here.');
        let next;
        try{next=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'user'}},audio:false});}
        catch(error){
          if(!nativeCamera?.getPhoto||closed)throw error;
          nativeFallback=true;
          await captureNativePhoto();
          return;
        }
        if(closed){next.getTracks().forEach(track=>track.stop());return;}
        stream=next;
        video.srcObject=stream;
        video.muted=true;
        video.hidden=false;
        try{await video.play();}
        catch{
          capture.textContent='Start preview';
          capture.disabled=false;
          message.textContent='Tap Start preview to see the camera.';
          return;
        }
        capture.disabled=false;
        message.textContent='Centre your face and capture the photo.';
      }catch(error){
        stop();
        video.hidden=true;
        if(closed)return;
        if(error.name==='NotAllowedError'||/permission|denied/i.test(error.message)){
          message.textContent=isAndroid?'Allow Camera in Android Settings → Apps → MoveRoute Captain → Permissions, then retry.':'Allow camera access for MoveRoute, then retry.';
        }else if(error.name==='NotReadableError'){
          message.textContent='Another app may be using the camera. Close it and try again.';
        }else if(/cancel/i.test(error.message)){
          message.textContent='Camera closed. Tap Retry camera to take a photo.';
        }else{
          message.textContent=isAndroid&&!nativeCamera
            ?'Install the updated MoveRoute Captain app to renew your photo here.'
            :'The camera did not start. Check camera permission and retry.';
        }
        capture.textContent='Retry camera';capture.disabled=false;
      }finally{opening=false;}
    }
    modal.querySelector('[data-close]').addEventListener('click',leave);
    modal.addEventListener('cancel',event=>{event.preventDefault();leave();});
    window.addEventListener('pagehide',leave,{once:true});
    capture.addEventListener('click',async()=>{
      if(!stream||photo){void open();return;}
      if(video.paused){
        try{
          await video.play();
          capture.textContent='Capture photo';
          message.textContent='Centre your face and capture the photo.';
        }catch{message.textContent='Could not start the preview. Close this window and try again.';}
        return;
      }
      if(!video.videoWidth||!video.videoHeight){
        message.textContent='Wait for the camera preview, then capture the photo.';
        return;
      }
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
