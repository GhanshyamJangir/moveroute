export function mountAccountDeletion(root=document){
  const form=root.querySelector('#account-deletion-form');
  const status=root.querySelector('#deletion-status');
  if(!form||!status)return;
  async function update(submit=false){
    const button=form.querySelector('button');
    button.disabled=true;
    try{
      const response=await fetch('/api/account-deletion',submit?{
        method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({confirm:true})
      }:{cache:'no-store'});
      if(response.status===401){
        form.hidden=true;
        status.textContent='Sign in using the appropriate link above, then return to this page to submit your request.';
        return;
      }
      const result=await response.json();
      if(!response.ok)throw new Error(result.error||'The request could not be processed.');
      form.hidden=Boolean(result.requestedAt);
      status.textContent=result.completedAt?'Your deletion request has been processed.'
        :result.requestedAt?'Your deletion request has been received. The MoveRoute team will review it.'
        :'This request applies to the account you are currently signed in to.';
    }catch(error){
      status.textContent=error.message||'Could not load this page. Try again.';
    }finally{button.disabled=false;}
  }
  form.addEventListener('submit',event=>{event.preventDefault();void update(true);});
  void update();
}
