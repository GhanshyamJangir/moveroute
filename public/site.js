import {page,renderShell,heading} from "/lib/ui.js";
import {renderHome,renderServices,renderEstimate,renderSurvey,renderTrack} from "/panels/website.js";
import {renderCustomer} from "/panels/customer.js";
import {renderMain} from "/panels/main.js";
import {renderPicker} from "/panels/picker.js";

const renderers={"/":renderHome,"/services":renderServices,"/customer":renderCustomer,"/estimate":renderEstimate,"/survey":renderSurvey,"/track":renderTrack,"/main":renderMain,"/picker":renderPicker};
Promise.resolve().then(()=>renderers[page]?.()).catch(error=>{
  const errorText=document.createElement("p");
  errorText.className="form-error";
  errorText.setAttribute("role","alert");
  errorText.textContent=error.message;
  renderShell('<section class="wrap page">'+heading("MoveRoute","This page couldn’t load","Please try again shortly.")+'</section>');
  document.querySelector(".page").append(errorText);
});
