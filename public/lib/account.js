import { api,action,input,handleSubmit } from "/lib/ui.js";

export function mountAuth(container,role,onSuccess) {
  const labels={customer:"Customer",picker:"Picker",admin:"Admin"};
  const labelsForRole=labels[role];
  function draw(register) {
    container.innerHTML='<form class="card entry-card auth-card"><h2>'+ (register?'Create account':labelsForRole+' sign in')+'</h2>'+
      (register?input("name","Full name",'minlength="2" maxlength="80" autocomplete="name" required'):"")+
      input("phone","Mobile number",'type="tel" inputmode="tel" maxlength="24" placeholder="10-digit mobile number" autocomplete="'+(register?"tel-national":"username")+'" required')+
      (register?input("email","Email for notifications",'type="email" maxlength="254" autocapitalize="none" autocomplete="email" required'):"")+
      (register&&role==="picker"?input("city","Service city",'minlength="2" maxlength="75" required'):"")+
      input("password","Password",'type="password" minlength="10" maxlength="128" autocomplete="'+(register?"new-password":"current-password")+'" required')+
      (register?'<p class="auth-hint">Use at least 10 characters.'+(role==="picker"?" Approval is required.":"")+'</p>':"")+
      '<p class="form-error" role="alert"></p><button class="button primary" type="submit">'+(register?"Register":"Sign in")+'</button>'+
      (role==="admin"?"":'<p class="auth-toggle"><button class="text-link" type="button">'+(register?"Back to sign in":"Create an account")+'</button></p>')+'</form>';
    const form=container.querySelector("form");
    form.querySelector(".auth-toggle button")?.addEventListener("click",()=>{
      draw(!register);
      container.querySelector("input").focus({preventScroll:true});
    });
    form.addEventListener("submit",event=>handleSubmit(event,async data=>{
      const result=await api(register?"/api/register":"/api/login",{...data,role});
      await onSuccess(result.user);
    }));
  }
  draw(false);
}

export function bookingLink(id){
  return action("Track Move","/track?id="+encodeURIComponent(id),"secondary");
}
