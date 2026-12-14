import { api,action,input,handleSubmit } from "/lib/ui.js";

export function mountAuth(container,role,onSuccess) {
  const labels={customer:"Customer",picker:"Picker",admin:"Admin"};
  const routes={customer:"/customer",picker:"/picker",admin:"/main"};
  const labelsForRole=labels[role];
  function draw(register) {
    container.innerHTML='<form class="card entry-card"><h2>'+ (register?'Create a '+labelsForRole+' Account':labelsForRole+' Sign In')+'</h2>'+
      (register?input("name","Full name",'minlength="2" maxlength="80" autocomplete="name" required'):"")+
      input("email","Email address",'type="email" maxlength="254" autocomplete="email" required')+
      (register?input("phone","Indian mobile number",'type="tel" inputmode="tel" pattern="[6-9][0-9]{9}" autocomplete="tel" required'):"")+
      (register&&role==="picker"?input("city","Service city",'minlength="2" maxlength="75" required'):"")+
      input("password","Password",'type="password" minlength="10" maxlength="128" autocomplete="'+(register?"new-password":"current-password")+'" required')+
      (register?'<p class="muted">Use at least 10 characters.'+(role==="picker"?" Main / Admin reviews your registration before you can take jobs.":"")+'</p>':"")+
      '<p class="form-error" role="alert"></p><button class="button primary" type="submit">'+(register?"Register":"Sign In")+'</button>'+
      (role==="admin"?"":'<p class="auth-toggle"><button class="text-link" type="button">'+(register?"Already registered? Sign in":"New here? Create an account")+'</button></p>')+'</form>';
    const form=container.querySelector("form");
    form.querySelector(".auth-toggle button")?.addEventListener("click",()=>draw(!register));
    form.addEventListener("submit",event=>handleSubmit(event,async data=>{
      const result=await api(register?"/api/register":"/api/login",{...data,role});
      if(result.user.role!==role) { window.location.assign(routes[result.user.role]);return; }
      await onSuccess(result.user);
    }));
  }
  draw(false);
}

export function bookingLink(id){
  return action("Track Move","/track?id="+encodeURIComponent(id),"secondary");
}
