/* MoveRoute Customer/Captain final mobile fixes: stable booking, trip-stage actions,
   and authenticated two-way chat. Does not fake GPS or payment confirmation. */
(()=>{
  const role=location.pathname==='/customer'?'customer':location.pathname==='/picker'?'picker':null;
  if(!role||window.__mrRideFinishing)return;window.__mrRideFinishing=true;
  const stylesheet=document.createElement('link');stylesheet.rel='stylesheet';stylesheet.href='/mr-ride-finishing.css?v=2';document.head.append(stylesheet);
  let root=document.querySelector('.ride-workspace');
  const statuses=new Set(['accepted','arrived','in_progress']);
  const contactCache=new Map();
  const wait=new Map();
  const esc=(value)=>String(value??'');
  const readStatus=card=>(card.querySelector('.badge')?.textContent||'').trim().toLowerCase();
  const rideId=card=>card.querySelector('[data-ride-id]')?.dataset.rideId||card.querySelector('.ride-action[data-id]')?.dataset.id||'';
  function trimCards(){
    // Customer: once ride starts, pre-trip route and Captain locator shortcuts disappear.
    if(role==='customer')for(const card of document.querySelectorAll('#customer-rides .ride-card')){
      const started=/in progress|ride started|completed|cancelled/.test(readStatus(card));
      card.querySelectorAll('.ride-map-actions').forEach(node=>{node.hidden=started;});
    }
  }
  async function peer(rideId){
    const entry=contactCache.get(rideId);
    if(entry&&Date.now()-entry.time<12000)return entry.data;
    if(wait.has(rideId))return wait.get(rideId);
    const promise=fetch('/api/ride-peer-chat?rideId='+encodeURIComponent(rideId),{credentials:'same-origin',cache:'no-store'})
      .then(async res=>{const data=await res.json();if(!res.ok)throw Error(data.error||'Contact unavailable');contactCache.set(rideId,{data,time:Date.now()});return data;})
      .finally(()=>wait.delete(rideId));
    wait.set(rideId,promise);return promise;
  }
  function button(text,cls){const el=document.createElement('button');el.type='button';el.className=cls;el.textContent=text;return el;}
  async function decorateCard(card){
    const id=rideId(card);if(!id||card.dataset.mrContactApplied==='1')return;
    card.dataset.mrContactApplied='1';
    const status=readStatus(card);const preOffer=/request sent|offered|new ride request/.test(status);
    const current=/(accepted|arrived|in progress|completed|payment pending)/.test(status);
    if(!preOffer&&!current)return;
    const existing=[...card.querySelectorAll(':scope > p')];
    if(role==='picker'){
      // A Captain must not see its own name/vehicle number in the passenger card.
      for(const p of existing)if(/^Captain:|^Vehicle number:/i.test(p.textContent.trim()))p.hidden=true;
    }
    const panel=document.createElement('div');panel.className='mr-peer-panel';
    const name=document.createElement('strong');name.textContent=role==='picker'?'Passenger':'Captain';panel.append(name);
    const actions=document.createElement('div');actions.className='mr-peer-buttons';panel.append(actions);
    const placement=card.querySelector('.ride-map-actions')||card.querySelector('.ride-action');
    if(placement)placement.before(panel);else card.append(panel);
    try{
      const info=await peer(id);if(!card.isConnected)return;
      name.textContent=(role==='picker'?'Passenger: ':'Captain: ')+(info.peerName||'Not assigned');
      if(info.canCall&&info.peerPhone){
        const tel=String(info.peerPhone).replace(/[^+0-9]/g,'');
        if(tel.length>=10&&tel.length<=15){const link=document.createElement('a');link.className='mr-peer-call';link.href='tel:'+tel;link.textContent='Call';link.setAttribute('aria-label','Call '+info.peerName);actions.append(link);}
      }
      if(info.canChat){
        const chat=button('Chat','mr-peer-chat');chat.addEventListener('click',()=>openChat(id,info.peerName||'Chat'));actions.append(chat);
      }
      // Before accepting the ride, only the passenger name is shown, never the phone.
    }catch{if(card.isConnected)name.textContent=role==='picker'?'Passenger details unavailable':'Captain details unavailable';}
  }
  let dialog=null,chatTimer=null,currentRide=null,chatBusy=false;
  function ensureDialog(){
    if(dialog)return dialog;
    dialog=document.createElement('dialog');dialog.className='mr-peer-dialog';dialog.setAttribute('aria-label','Ride chat');
    const head=document.createElement('div');head.className='mr-peer-chat-head';
    const title=document.createElement('strong');title.className='mr-chat-name';head.append(title);
    const close=button('×','mr-chat-close');close.setAttribute('aria-label','Close chat');close.addEventListener('click',()=>dialog.close());head.append(close);
    const messages=document.createElement('div');messages.className='mr-chat-messages';messages.setAttribute('aria-live','polite');
    const form=document.createElement('form');form.className='mr-chat-send';
    const input=document.createElement('input');input.name='message';input.autocomplete='off';input.maxLength=500;input.placeholder='Message';input.required=true;
    const send=document.createElement('button');send.textContent='Send';send.type='submit';form.append(input,send);
    const err=document.createElement('p');err.className='mr-chat-error';err.setAttribute('role','alert');
    dialog.append(head,messages,form,err);document.body.append(dialog);
    dialog.addEventListener('click',e=>{if(e.target===dialog)dialog.close();});
    dialog.addEventListener('close',()=>{currentRide=null;if(chatTimer)clearInterval(chatTimer);chatTimer=null;});
    form.addEventListener('submit',async e=>{
      e.preventDefault();if(chatBusy||!currentRide)return;
      const text=input.value.trim();if(!text)return;
      chatBusy=true;send.disabled=true;err.textContent='';
      try{
        const res=await fetch('/api/ride-peer-chat',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({rideId:currentRide,message:text})});
        const data=await res.json();if(!res.ok)throw Error(data.error||'Could not send message');
        input.value='';await updateChat();
      }catch(error){err.textContent=error.message;}finally{chatBusy=false;send.disabled=false;}
    });
    return dialog;
  }
  async function updateChat(){
    if(!dialog?.open||!currentRide)return;
    const id=currentRide,wrap=dialog.querySelector('.mr-chat-messages');
    try{
      const info=await peer(id);if(!dialog.open||currentRide!==id)return;
      if(!info.canChat){dialog.querySelector('.mr-chat-error').textContent='Chat closed for this ride';return;}
      // Re-render only if message count/latest ID changed. Preserve scroll during polling.
      const signature=info.messages.map(m=>m.id).join('|');if(signature===wrap.dataset.signature)return;
      const bottom=wrap.scrollHeight-wrap.scrollTop-wrap.clientHeight<60;
      wrap.replaceChildren();for(const msg of info.messages){
        const bubble=document.createElement('div');bubble.className='mr-chat-bubble '+(msg.own?'mine':'theirs');bubble.textContent=esc(msg.text);wrap.append(bubble);
      }
      wrap.dataset.signature=signature;if(bottom)wrap.scrollTop=wrap.scrollHeight;
    }catch(error){dialog.querySelector('.mr-chat-error').textContent=error.message;}
  }
  function openChat(id,who){
    ensureDialog();currentRide=id;dialog.querySelector('.mr-chat-name').textContent=who;
    dialog.querySelector('.mr-chat-messages').replaceChildren();delete dialog.querySelector('.mr-chat-messages').dataset.signature;
    dialog.querySelector('.mr-chat-error').textContent='';
    if(!dialog.open)dialog.showModal();void updateChat();
    if(chatTimer)clearInterval(chatTimer);
    chatTimer=setInterval(()=>{contactCache.delete(id);void updateChat();},5000);
  }
  let scheduled=false;
  function enhance(){
    trimCards();
    for(const card of document.querySelectorAll((role==='customer'?'#customer-rides':'#staff-rides')+' .ride-card'))void decorateCard(card);
  }
  const observer=new MutationObserver(()=>{if(scheduled)return;scheduled=true;requestAnimationFrame(()=>{scheduled=false;enhance();});});
  observer.observe(document.body,{childList:true,subtree:true});enhance();
})();
