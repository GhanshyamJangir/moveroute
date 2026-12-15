
/* MoveRoute free trip tools */
import '/mr-free-tools.js';
import {page,renderShell,heading} from "/lib/ui.js";
import {renderHome,renderServices,renderEstimate,renderSurvey,renderTrack} from "/panels/website.js";
import {renderCustomer} from "/panels/customer.js";
import {renderMain} from "/panels/main.js";
import {renderPicker} from "/panels/picker.js";

const renderers={"/":renderHome,"/services":renderServices,"/customer":renderCustomer,"/estimate":renderEstimate,"/survey":renderSurvey,"/track":renderTrack,"/main":renderMain,"/picker":renderPicker};
Promise.resolve().then(()=>renderers[page]?.()).catch(error=>{
  if(page==="/customer"){
    renderShell('<section class="wrap page panel-page"><div class="panel-title"><h1>My bookings</h1></div><p class="form-error" role="alert"></p><button class="button secondary" type="button">Try again</button></section>');
    document.querySelector(".panel-page [role=alert]").textContent=error.message;
    document.querySelector(".panel-page button").addEventListener("click",()=>window.location.reload());
    return;
  }
  const errorText=document.createElement("p");
  errorText.className="form-error";
  errorText.setAttribute("role","alert");
  errorText.textContent=error.message;
  renderShell('<section class="wrap page">'+heading("MoveRoute","This page couldn’t load","Please try again shortly.")+'</section>');
  document.querySelector(".page").append(errorText);
});

/* MR_RIDE_MIX_UI_2026 */
if (["/customer","/picker"].includes(location.pathname)) {
  import("/ride-mix-ui.js").catch(error=>console.warn("Ride UI enhancement unavailable",error));
}

/* MR_PILOT_UX_V1 */
if (['/customer','/picker'].includes(location.pathname)) {
  import('/mr-pilot-ux.js').catch(error=>console.warn('Pilot UI module unavailable',error));
}

/* MR_RIDE_MOBILE_FIXES_V2 */
if(['/customer','/picker'].includes(location.pathname)){import('/mr-ride-finishing.js').catch(error=>console.warn('Ride UI extension unavailable',error));}

/* MR_PROFILE_TOOLS_UI_V1 */
if (["/customer","/picker"].includes(location.pathname)) {
  import("/mr-profile-tools.js").catch(error=>console.warn("Profile tools enhancement unavailable",error));
}
