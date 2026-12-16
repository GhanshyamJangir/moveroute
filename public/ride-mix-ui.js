/* MoveRoute ride-first UX enhancement; progressive, no booking API changes. */
(()=>{
  if(!['/customer','/picker'].includes(location.pathname))return;
  document.documentElement.classList.add('mr-ride-mix');
  const role=location.pathname==='/picker'?'captain':'customer';
  document.documentElement.dataset.mrRole=role;
  const stylesheet=document.createElement('link');
  stylesheet.rel='stylesheet';stylesheet.href='/ride-mix-ui.css?v=20261215';document.head.append(stylesheet);
  const icons={Rides:'🏍',Parcel:'▣',Moves:'▤',Profile:'◉'};
  const safeStorage=(key,value)=>{try{if(value===undefined)return localStorage.getItem(key)||'';localStorage.setItem(key,value);}catch{return '';}};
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
  function augmentRideForm(){
    if(role!=='customer')return;
    const form=document.querySelector('#ride-book-form');if(!form||form.dataset.mrQuickPlaces)return;
    const pickup=form.querySelector('[name="pickup"]'),drop=form.querySelector('[name="drop"]');
    if(!pickup||!drop)return;
    form.dataset.mrQuickPlaces='1';
    const container=document.createElement('div');container.className='mr-quick-places';
    const title=document.createElement('span');title.textContent='Saved places';title.className='mr-quick-title';
    const buttons=document.createElement('div');buttons.className='mr-quick-controls';
    for(const name of ['Home','Work']){
      const button=document.createElement('button');button.type='button';button.className='mr-quick-place';button.textContent=name;
      button.addEventListener('click',()=>{
        const key='mr-place-'+name.toLowerCase();const existing=safeStorage(key);
        if(existing){form.dispatchEvent(new CustomEvent('moveroute:search-place',{detail:{name:'drop',query:existing}}));return;}
        const entered=(drop.value||pickup.value||'').trim();
        if(!entered){form.querySelector('[data-place-trigger=drop]')?.click();return;}
        safeStorage(key,entered);button.title=name+' saved';
      });
      button.title='Tap to use saved '+name+' destination. To save, type an address first, then tap.';
      buttons.append(button);
    }
    const save=document.createElement('button');save.type='button';save.className='mr-save-place';save.textContent='Save current';
    save.addEventListener('click',()=>{
      const address=(drop.value||pickup.value||'').trim();if(!address)return;
      const target=window.prompt('Save as Home or Work?','Home');if(!target||!['home','work'].includes(target.toLowerCase().trim()))return;
      safeStorage('mr-place-'+target.toLowerCase().trim(),address);
      save.textContent='Saved ✓';setTimeout(()=>{if(save.isConnected)save.textContent='Save current';},1600);
    });
    buttons.append(save);container.append(title,buttons);
    const destination=drop.closest('.ride-place')||drop.closest('label');destination?.after(container);
  }
  function compactNotices(){
    document.querySelectorAll('.ride-message,.form-error,[role="alert"]').forEach(el=>{
      if(!el.textContent.trim())el.classList.add('mr-empty-notice');else el.classList.remove('mr-empty-notice');
    });
  }
  function decorate(){if(refocus())return;augmentTabs();augmentRideForm();compactNotices();}
  let queued=false;
  const observer=new MutationObserver(()=>{if(queued)return;queued=true;requestAnimationFrame(()=>{queued=false;decorate();});});
  observer.observe(document.body,{childList:true,subtree:true});
  decorate();
})();
