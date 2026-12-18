(() => {
  const link=document.querySelector('[data-legal-back] a');
  if(!link||!document.referrer)return;
  try{
    const source=new URL(document.referrer);
    if(source.origin!==location.origin||source.pathname===location.pathname)return;
    link.addEventListener('click',event=>{
      if(event.ctrlKey||event.metaKey||event.shiftKey||event.altKey||history.length<2)return;
      event.preventDefault();
      history.back();
    });
  }catch{}
})();
