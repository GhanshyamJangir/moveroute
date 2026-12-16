/* MoveRoute ride-first UX enhancement; progressive, no booking API changes. */
(()=>{
  if(!['/customer','/picker'].includes(location.pathname))return;
  document.documentElement.classList.add('mr-ride-mix');
  const role=location.pathname==='/picker'?'captain':'customer';
  document.documentElement.dataset.mrRole=role;
  const stylesheet=document.createElement('link');
  stylesheet.rel='stylesheet';stylesheet.href='/ride-mix-ui.css?v=20261215';document.head.append(stylesheet);
  const icons={Rides:'🏍',Parcel:'▣',Moves:'▤',Profile:'◉'};
  const refocus=()=>{const current=document.activeElement;return current instanceof HTMLInputElement||current instanceof HTMLTextAreaElement;};
  function augmentTabs(){
    const tabs=[...document.querySelectorAll('[data-customer-tab],[data-captain-tab]')];
    for(const tab of tabs){
      if(tab.querySelector('svg'))continue;
      const name=tab.textContent.trim();const short=/ride/i.test(name)?'Rides':/parcel/i.test(name)?'Parcel':/mov/i.test(name)?'Moves':/profile/i.test(name)?'Profile':null;
      if(!short)continue;
      if(tab.dataset.mrDecorated!==short){tab.dataset.mrDecorated=short;tab.innerHTML='<span class="mr-tab-icon" aria-hidden="true">'+icons[short]+'</span><span>'+short+'</span>';tab.setAttribute('aria-label',short);}
    }
  }
  function compactNotices(){
    document.querySelectorAll('.ride-message,.form-error,[role="alert"]').forEach(el=>{
      if(!el.textContent.trim())el.classList.add('mr-empty-notice');else el.classList.remove('mr-empty-notice');
    });
  }
  function decorate(){if(refocus())return;augmentTabs();compactNotices();}
  let queued=false;
  const observer=new MutationObserver(()=>{if(queued)return;queued=true;requestAnimationFrame(()=>{queued=false;decorate();});});
  observer.observe(document.body,{childList:true,subtree:true});
  decorate();
})();
