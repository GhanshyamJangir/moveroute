/* MoveRoute: keep trip tools inside Captain Profile and hide redundant refresh controls.
   Existing rides polling and earnings polling are not changed. */
if (['/customer','/picker'].includes(location.pathname)) {
  document.documentElement.classList.add('mr-hide-manual-refresh');
  if (!document.querySelector('link[data-mr-profile-tools]')) {
    const link=document.createElement('link');
    link.rel='stylesheet';link.href='/mr-profile-tools.css';link.dataset.mrProfileTools='1';
    document.head.append(link);
  }
  if (location.pathname==='/picker') {
    let observer;
    const relocate=()=>{
      const profile=document.querySelector('#captain-profile');
      const tools=document.querySelector('#mr-free-tools');
      if (!profile||!tools) return;
      if (tools.parentElement!==profile) {
        tools.classList.add('mr-tools-in-profile');
        tools.querySelector('.mr-tool-close')?.remove();
        profile.append(tools);
      }
      if (observer) {observer.disconnect();observer=null;}
    };
    observer=new MutationObserver(relocate);
    observer.observe(document.documentElement,{subtree:true,childList:true});
    relocate();
    window.addEventListener('pagehide',()=>observer?.disconnect(),{once:true});
  }
  if(location.pathname==='/customer'){
    const relocate=()=>{
      const rides=document.querySelector('#customer-rides');
      const profile=document.querySelector('.customer-profile-card');
      const tools=document.querySelector('#mr-free-tools');
      if(!tools||!rides||!profile)return;
      const host=rides.querySelector('.ride-cards .ride-card')?rides:profile;
      if(tools.parentElement===host)return;
      tools.classList.add('mr-customer-tools');
      tools.querySelector('.mr-tool-close')?.remove();
      host.append(tools);
    };
    const observer=new MutationObserver(relocate);
    observer.observe(document.body,{subtree:true,childList:true});
    relocate();
    window.addEventListener('pagehide',()=>observer.disconnect(),{once:true});
  }
}
