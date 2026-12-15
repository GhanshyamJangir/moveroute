/* Safe self-contained password recovery view for Customer and Captain. */
export function mountPasswordRecovery(container,role,onBack){
  let challengeId='',email='';
  function draw(step){
    container.innerHTML=step==='request'?
      '<form class="card entry-card recovery-form"><h2>Forgot password</h2><label>Email<input name="email" type="email" autocomplete="email" maxlength="254" required placeholder="Registered email"></label><p role="alert" class="form-error"></p><button class="button primary" type="submit">Send OTP</button><button class="text-link recovery-back" type="button">Back to sign in</button></form>':
      '<form class="card entry-card recovery-form"><h2>Reset password</h2><label>6-digit OTP<input name="otp" type="text" inputmode="numeric" pattern="[0-9]{6}" maxlength="6" required autocomplete="one-time-code"></label><label>New password<input name="password" type="password" minlength="10" maxlength="128" required autocomplete="new-password"></label><p role="alert" class="form-error"></p><button class="button primary" type="submit">Update password</button><button class="text-link recovery-back" type="button">Back to sign in</button></form>';
    const form=container.querySelector('form');
    form.querySelector('.recovery-back').addEventListener('click',onBack);
    form.addEventListener('submit',async event=>{
      event.preventDefault();const button=form.querySelector('button[type=submit]'),notice=form.querySelector('[role=alert]');button.disabled=true;notice.textContent='';
      try{
        const values=Object.fromEntries(new FormData(form));
        const res=await fetch('/api/account-recovery',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(step==='request'?{action:'request',role,email:values.email}:{action:'confirm',role,email,challengeId,otp:values.otp,password:values.password})});
        const data=await res.json();if(!res.ok)throw new Error(data.error||'Try again.');
        if(step==='request'){
          email=values.email.trim();challengeId=data.challengeId||'';
          if(!challengeId){notice.textContent='If this email is registered, a verification code has been sent.';return;}
          draw('confirm');
        }else{container.innerHTML='<article class="card entry-card recovery-form"><h2>Password updated</h2><p>Sign in with your new password.</p><button class="button primary" type="button">Sign in</button></article>';container.querySelector('button').addEventListener('click',onBack);}
      }catch(error){notice.textContent=error.message;}finally{button.disabled=false;}
    });
  }
  draw('request');
}
