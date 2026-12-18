import {mountAccountDeletion} from '/lib/account-deletion.js';

const legalTitles={privacy:'Privacy policy','delete-account':'Delete account'};
export const pageButton=(key,label)=>`<button class="button secondary mr-profile-page-link" type="button" data-app-open="${key}">${label}<span aria-hidden="true">›</span></button>`;
export const appPage=(key,title,body)=>`<dialog class="mr-app-subpage" data-app-page="${key}" aria-label="${title}"><header><button class="button secondary" type="button" data-app-back aria-label="Back">‹ Back</button><h2>${title}</h2></header><div class="mr-app-subpage-body">${body}</div></dialog>`;

export function mountAppPages(root,{onClose=()=>{}}={}){
  const legal=document.createElement('div');
  legal.innerHTML=Object.entries(legalTitles).map(([key,title])=>appPage(key,title,'<p role="status">Loading…</p>')).join('');
  root.append(legal);
  let current=null,dialog,origin,locked=false,navigatingBack=false;
  const page=key=>[...root.querySelectorAll('[data-app-page]')].find(node=>node.dataset.appPage===key);
  async function loadLegal(key,target){
    if(!Object.hasOwn(legalTitles,key)||target.dataset.loaded)return;
    const body=target.querySelector('.mr-app-subpage-body');
    target.dataset.loaded='loading';
    try{
      const response=await fetch('/'+key,{credentials:'same-origin'});
      if(!response.ok)throw Error();
      const documentPage=new DOMParser().parseFromString(await response.text(),'text/html');
      const content=documentPage.querySelector('main > article,main > section');
      if(!content)throw Error();
      content.querySelector('h1')?.remove();
      content.querySelector('[data-legal-back]')?.remove();
      body.replaceChildren(...content.childNodes);
      for(const link of body.querySelectorAll('a[href="/privacy"],a[href="/delete-account"]')){
        link.dataset.appOpen=link.getAttribute('href').slice(1);
      }
      if(key==='delete-account')mountAccountDeletion(body);
      target.dataset.loaded='1';
    }catch{
      delete target.dataset.loaded;
      body.innerHTML='<p role="status">This page could not load. Go back and try again.</p>';
    }
  }
  function sync(){
    if(!current||locked)return;
    const next=page(current);
    if(!next||(next===dialog&&dialog.open))return;
    if(dialog?.open)dialog.close();
    dialog=next;
    dialog.showModal();
    const image=dialog.querySelector('[data-doc-src]:not([src])');
    if(image)image.src=image.dataset.docSrc;
    void loadLegal(current,dialog);
  }
  function show(key,trigger){
    if(locked||navigatingBack||key===current||!page(key))return false;
    if(!current)origin=trigger;
    history.pushState({...history.state,mrAppPage:key},'','#'+key);
    current=key;
    sync();
    return true;
  }
  function close(){
    if(dialog?.open)dialog.close();
    current=null;
    dialog=null;
    const previous=origin;
    origin=null;
    onClose(previous);
    previous?.focus({preventScroll:true});
  }
  function back(){
    if(!current||locked||navigatingBack)return false;
    navigatingBack=true;
    history.back();
    return true;
  }
  window.addEventListener('popstate',event=>{
    navigatingBack=false;
    if(locked)return;
    const key=event.state?.mrAppPage;
    if(key&&page(key)&&current){current=key;sync();}
    else if(current)close();
  });
  root.addEventListener('click',event=>{
    if(event.target.closest('[data-app-back]')){event.preventDefault();back();return;}
    const trigger=event.target.closest('[data-app-open]');
    if(trigger){event.preventDefault();show(trigger.dataset.appOpen,trigger);}
  });
  root.addEventListener('cancel',event=>{
    if(!event.target.matches('[data-app-page]'))return;
    event.preventDefault();
    back();
  },true);
  return {
    show,sync,back,
    setLocked(value){
      locked=value;
      if(locked&&current){
        history.replaceState({...history.state,mrAppPage:null},'',location.pathname+location.search);
        close();
      }
    }
  };
}
