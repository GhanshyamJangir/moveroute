import { api,action,input,handleSubmit,playBrandAnimation } from "/lib/ui.js";
import {mountPasswordRecovery} from "/lib/password-recovery.js";
import {nativeDeviceToken} from "/lib/native-role-lock.js";

const mobileLength=10;
const photoFields=[
  ["aadhaarFront","Aadhaar front image"],
  ["aadhaarBack","Aadhaar back image"],
  ["vehicleRc","Vehicle RC image"],
  ["drivingLicense","Driving licence image"],
  ["livePhoto","Live photo"],["insurance","Vehicle insurance"]
];
const vehicleTypes=[['bike','Bike'],['auto','Auto']];
const imagePicker=([name,label])=>name==='livePhoto'?`<div class="picker-image-field"><strong>Live selfie</strong><input hidden name="livePhoto" type="file" accept="image/jpeg"><button type="button" class="button secondary take-photo" data-camera="livePhoto">Open camera</button><small data-file-status="livePhoto">Camera required</small></div>`:`<div class="picker-image-field"><label for="picker-${name}">${label}</label><div class="picker-image-actions"><input id="picker-${name}" name="${name}" type="file" accept="image/jpeg,image/png,image/webp" required aria-label="Upload ${label}"><button type="button" class="button secondary take-photo" data-camera="${name}">Use camera</button></div><small class="picker-file-status" data-file-status="${name}">Max 1 MB</small></div>`;
const vehiclePicker=()=>`<label>Vehicle type<select name="vehicleType" required>${vehicleTypes.map(([value,label])=>`<option value="${value}">${label}</option>`).join('')}</select></label><fieldset class="vehicle-entry"><legend>Vehicle number</legend><div class="vehicle-parts"><input aria-label="State letters" name="vehicleState" maxlength="2" minlength="2" pattern="[A-Za-z]{2}" inputmode="text" autocomplete="off" autocapitalize="characters" placeholder="RJ" required><input aria-label="District digits" name="vehicleDistrict" maxlength="2" minlength="2" pattern="[0-9]{2}" inputmode="numeric" placeholder="14" required><input aria-label="Series letters" name="vehicleSeries" maxlength="2" minlength="2" pattern="[A-Za-z]{2}" inputmode="text" autocomplete="off" autocapitalize="characters" placeholder="AB" required><input aria-label="Last four digits" name="vehicleDigits" maxlength="4" minlength="4" pattern="[0-9]{4}" inputmode="numeric" placeholder="1234" required></div><input type="hidden" name="vehicleNo"></fieldset>`;

const mobileDigits=value=>value.trimStart().replace(/^\+91/,"").replace(/\D/g,"");

export function mountAuth(container,role,onSuccess) {
  const roleLabel=role==='picker'?'Captain':role==='customer'?'Customer':'Admin';
  function draw(register) {
    container.innerHTML='<form class="card entry-card auth-card rapid-auth">'+ (register?'<h2>'+(role==='picker'?'Captain sign up':'Create account')+'</h2>':role==='admin'?'<h2>Admin sign in</h2>':'')+
      (register?input("name","Full name",'minlength="2" maxlength="80" autocomplete="name" required'):"")+
      input("phone","Mobile number",'type="tel" inputmode="numeric" minlength="10" maxlength="10" pattern="[6-9][0-9]{9}" title="Enter a 10-digit Indian mobile number" placeholder="10-digit mobile number" autocomplete="'+(register?"tel-national":"username")+'" required')+
      (register?input("email","Email for notifications",'type="email" maxlength="254" autocapitalize="none" autocomplete="email" required'):"")+
      (register&&role==="picker"?input("city","City",'minlength="2" maxlength="75" required')+
        vehiclePicker()+
        input("aadhaarNo","Aadhaar no.",'type="text" inputmode="numeric" minlength="12" maxlength="12" pattern="[0-9]{12}" autocomplete="off" placeholder="12-digit Aadhaar number" required')+
        photoFields.map(imagePicker).join(""):"")+
      input("password","Password",'type="password" minlength="10" maxlength="128" autocomplete="'+(register?"new-password":"current-password")+'" required')+
      (register?'<p class="auth-hint">'+(role==="picker"?'All fields are required.':'Use at least 10 characters.')+'</p>':"")+
      '<p class="form-error" role="alert"></p><button class="button primary" type="submit">'+(register?"Register":"Sign in")+'</button>'+
      (role==="admin"?"":'<p class="auth-toggle"><button class="text-link" type="button">'+(register?"Back to sign in":"Create an account")+'</button></p>')+'</form>';
    if(register&&role==="picker"){
      container.insertAdjacentHTML("beforeend",'<dialog class="picker-camera-dialog" aria-label="Take document photo"><div class="picker-camera-content"><h3>Take photo</h3><video autoplay playsinline muted></video><div class="picker-camera-controls"><button class="button primary snap-photo" type="button">Capture</button><button class="button secondary close-camera" type="button">Cancel</button></div><p class="camera-error" role="alert"></p></div></dialog>');
    }
    const form=container.querySelector("form");
    /* RECOVERY_TRIGGER */
    if(!register && role!=='admin'){
      const button=document.createElement('button');
      button.type='button';button.className='text-link forgot-password-link';button.textContent='Forgot password?';
      form.appendChild(button);
      button.addEventListener('click',()=>mountPasswordRecovery(container,role,()=>draw(false)));
    }
    // Password visibility toggle for login and registration (Customer/Captain).
    form.insertAdjacentHTML('afterbegin','<div class="mr-word"><b>MoveRoute</b><span>'+roleLabel+' · Jaipur</span></div>');
    const passwordField=form.elements.password;
    if(passwordField && !passwordField.parentElement.querySelector('.password-eye-toggle')){
      const holder=passwordField.parentElement;
      holder.classList.add('password-eye-field');
      const eye=document.createElement('button');
      eye.type='button';
      eye.className='password-eye-toggle';
      eye.setAttribute('aria-label','Show password');
      eye.setAttribute('aria-pressed','false');
      const drawEye=visible=>{
        eye.innerHTML=visible
          ? '<svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 3l18 18"/><path d="M10.6 5.1A10.6 10.6 0 0 1 12 5c5 0 9 4 10 7a12.8 12.8 0 0 1-3.2 4.7"/><path d="M6.5 6.6C4.4 8 2.8 10 2 12c1 3 5 7 10 7 1.6 0 3.1-.4 4.3-1"/></svg>'
          : '<svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/></svg>';
        eye.setAttribute('aria-label',visible?'Hide password':'Show password');
        eye.setAttribute('aria-pressed',String(visible));
      };
      drawEye(false);
      holder.appendChild(eye);
      eye.addEventListener('click',()=>{
        const visible=passwordField.type==='password';
        passwordField.type=visible?'text':'password';
        drawEye(visible);
      });
    }

    const mobile=form.elements.phone;
    mobile.addEventListener("input",()=>{
      const value=mobileDigits(mobile.value).slice(0,mobileLength);
      if(value===mobile.value)return;
      const cursor=mobileDigits(mobile.value.slice(0,mobile.selectionStart)).length;
      mobile.value=value;
      mobile.setSelectionRange(cursor,cursor);
    });
    const aadhaarInput=form.elements.aadhaarNo;
    aadhaarInput?.addEventListener("input",()=>{
      aadhaarInput.value=aadhaarInput.value.replace(/\D/g,"").slice(0,12);
    });
    if(register&&role==="picker"){
      setupVehicleFields(form);
      setupPhotoFields(container,form);
    }
    mobile.addEventListener("paste",event=>{
      const digits=mobileDigits(event.clipboardData.getData("text"));
      event.preventDefault();
      if(!digits)return;
      const start=mobile.selectionStart;
      const end=mobile.selectionEnd;
      const remaining=mobileLength-mobile.value.length+(end-start);
      mobile.setRangeText(digits.slice(0,remaining),start,end,"end");
    });
    form.querySelector(".auth-toggle button")?.addEventListener("click",()=>{
      draw(!register);
      playBrandAnimation(3000);
      container.querySelector("input").focus({preventScroll:true});
    });
    form.addEventListener("submit",event=>handleSubmit(event,async data=>{
      if(register&&role==="picker"){
        const aadhaar=String(data.aadhaarNo||"");
        if(!/^[0-9]{12}$/.test(aadhaar))throw new Error("Enter a valid 12-digit Aadhaar number.");
        const vehicle=String(form.elements.vehicleNo.value||"");
        if(!/^[A-Z]{2}[0-9]{2}[A-Z]{2}[0-9]{4}$/.test(vehicle))throw new Error("Enter all four vehicle-number sections correctly.");
        if(!vehicleTypes.some(([value])=>value===String(data.vehicleType||'')))throw new Error('Choose a valid vehicle type.');
        const upload=new FormData(form);
        upload.set("role",role);
        upload.set("deviceId",await nativeDeviceToken()||"");
        for(const [field] of photoFields){
          const file=upload.get(field);
          if(!(file instanceof File)||!file.size)throw new Error("All six required images must be provided.");
          if(file.size>1000000)throw new Error("Each image must be 1 MB or less.");
        }
        if(photoFields.reduce((n,[key])=>n+upload.get(key).size,0)>4200000)throw Error('Please reduce the combined image size to 4.2 MB.');
        const response=await fetch("/api/picker-register" ,{method:"POST",body:upload});
        const result=await response.json().catch(()=>({}));
        if(!response.ok)throw new Error(result.error||"Registration failed.");
        await onSuccess(result.user);
        return;
      }
      const result=await api(register?"/api/register":"/api/login",{...data,role,deviceId:await nativeDeviceToken()});
      await onSuccess(result.user);
    }));
  }
  draw(false);
}

export function bookingLink(id){
  return action("Track Move","/track?id="+encodeURIComponent(id),"secondary");
}

function setupVehicleFields(form){
  const names=["vehicleState","vehicleDistrict","vehicleSeries","vehicleDigits"];
  const inputs=names.map(name=>form.elements[name]);
  const sizes=[2,2,2,4];
  inputs.forEach((field,index)=>{
    const update=()=>{
      const value=index===0||index===2?field.value.toUpperCase().replace(/[^A-Z]/g,""):field.value.replace(/\D/g,"");
      field.value=value.slice(0,sizes[index]);
      form.elements.vehicleNo.value=inputs.map(input=>input.value).join("");
      if(field.value.length===sizes[index]&&index<inputs.length-1&&document.activeElement===field)inputs[index+1].focus();
    };
    field.addEventListener("input",update);
    field.addEventListener("paste",event=>{
      const raw=event.clipboardData?.getData("text")?.replace(/[^A-Za-z0-9]/g,"").toUpperCase()||"";
      if(index===0&&/^[A-Z]{2}[0-9]{2}[A-Z]{2}[0-9]{4}$/.test(raw)){
        event.preventDefault();
        let offset=0;
        inputs.forEach((input,i)=>{input.value=raw.slice(offset,offset+sizes[i]);offset+=sizes[i];});
        form.elements.vehicleNo.value=raw;
        inputs[3].focus();
      }
    });
  });
}

function setupPhotoFields(container,form){
  const dialog=container.querySelector(".picker-camera-dialog");
  const video=dialog.querySelector("video");
  let stream=null,activeField=null;
  const close=()=>{
    stream?.getTracks().forEach(track=>track.stop());
    stream=null;
    video.srcObject=null;
    if(dialog.open)dialog.close();
  };
  dialog.querySelector(".close-camera").addEventListener("click",close);
  dialog.addEventListener("cancel",()=>close());
  for(const [field] of photoFields){
    const input=form.elements[field];
    input.addEventListener("change",()=>{
      container.querySelector(`[data-file-status="${field}"]`).textContent=input.files?.[0]?.name||"No image selected.";
    });
  }
  container.querySelectorAll(".take-photo").forEach(button=>button.addEventListener("click",async()=>{
    activeField=button.dataset.camera;
    const error=dialog.querySelector(".camera-error");
    error.textContent="";
    if(!navigator.mediaDevices?.getUserMedia){
      error.textContent="Camera unavailable. Check permissions and use HTTPS.";
      dialog.showModal();return;
    }
    dialog.showModal();
    try{
      stream=await navigator.mediaDevices.getUserMedia({audio:false,video:{facingMode:{ideal:activeField==="livePhoto"?"user":"environment"}}});
      if(!dialog.open){close();return;}
      video.srcObject=stream;
      await video.play();
    }catch(err){error.textContent="Camera access is unavailable. Allow camera permission (HTTPS required).";}
  }));
  dialog.querySelector(".snap-photo").addEventListener("click",async()=>{
    if(!stream||!video.videoWidth||!activeField)return;
    const scale=Math.min(1,1280/Math.max(video.videoWidth,video.videoHeight));
    const canvas=document.createElement("canvas");
    canvas.width=Math.round(video.videoWidth*scale);
    canvas.height=Math.round(video.videoHeight*scale);
    canvas.getContext("2d").drawImage(video,0,0,canvas.width,canvas.height);
    const blob=await new Promise(resolve=>canvas.toBlob(resolve,"image/jpeg",0.78));
    if(!blob){dialog.querySelector(".camera-error").textContent="Could not capture photo.";return;}
    if(blob.size>1000000){dialog.querySelector(".camera-error").textContent="Photo is larger than 1 MB. Please try again.";return;}
    const file=new File([blob],activeField+"-camera.jpg",{type:"image/jpeg"});
    const transfer=new DataTransfer();
    transfer.items.add(file);
    form.elements[activeField].files=transfer.files;
    form.elements[activeField].dispatchEvent(new Event("change",{bubbles:true}));
    close();
  });
}
