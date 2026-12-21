const hi={'Home':'होम','Work':'ऑफिस','My rides':'मेरी राइड','Rides':'राइड','Profile':'प्रोफ़ाइल','Earnings':'कमाई','Cash only':'केवल नकद','Mobile number':'मोबाइल नंबर','Password':'पासवर्ड','Sign in':'लॉगिन','Full name':'पूरा नाम','Create account':'खाता बनाएँ','Create an account':'खाता बनाएँ','Forgot password?':'पासवर्ड भूल गए?','Send OTP':'OTP भेजें','Mobile OTP':'मोबाइल OTP','Register':'पंजीकरण करें','Pickup':'पिकअप','Drop':'मंज़िल','Enter pickup location':'पिकअप स्थान लिखें','Search drop location':'मंज़िल खोजें','Where are you going?':'कहाँ जाना है?','Recent rides':'पिछली राइड','Confirm your bike':'बाइक की पुष्टि करें','Book Bike':'बाइक बुक करें','Book bike':'बाइक बुक करें','Bike':'बाइक','Auto':'ऑटो','Choose your ride':'अपनी सवारी चुनें','Book Auto':'ऑटो बुक करें','Trip history':'राइड का इतिहास','Saved places':'सहेजी हुई जगहें','Support':'सहायता','Ride support':'राइड सहायता','Sign out':'लॉगआउट','Cancel ride':'राइड रद्द करें','Cancel':'रद्द करें','Back':'वापस','Captain on the way':'कैप्टन रास्ते में हैं','Pickup OTP':'पिकअप OTP','Call':'कॉल करें','Close':'बंद करें','Ride complete':'राइड पूरी हुई','Submit rating':'रेटिंग भेजें','Go online':'ऑनलाइन जाएँ','Online':'ऑनलाइन','Offline':'ऑफ़लाइन','Accept':'स्वीकार करें','Decline':'अस्वीकार करें','Verify & start':'पुष्टि करके शुरू करें','Finish ride':'राइड पूरी करें','Confirm cash received':'नकद मिलने की पुष्टि करें','My earnings':'मेरी कमाई','Day':'दिन','Month':'महीना','Refresh':'रीफ़्रेश','Collected':'प्राप्त राशि','Commission':'कमीशन','Net earnings':'शुद्ध कमाई','Cash rides':'नकद राइड','Approval pending':'मंज़ूरी बाकी है','Vehicle details':'वाहन की जानकारी','Add Home':'घर जोड़ें','Add Work':'ऑफिस जोड़ें','Submit':'जमा करें'};
if(['/customer','/picker'].includes(location.pathname)){
 const enabled=localStorage.getItem('mr-locale')==='hi';
 document.documentElement.lang=enabled?'hi':'en-IN';
 function translate(node){
  if(node.nodeType===3){
   const key=node.data.trim();
   if(enabled&&Object.hasOwn(hi,key)&&!node.parentElement?.closest('option,textarea,script,style'))node.data=node.data.replace(key,hi[key]);
   return;
  }
  if(node.nodeType!==1)return;
  if(node.matches('.rapid-auth,.customer-profile-card,#captain-profile')&&!node.querySelector('.mr-lang')){
   const b=document.createElement('button');b.className='mr-lang';b.type='button';b.textContent=enabled?'English':'हिन्दी';
   b.onclick=()=>{localStorage.setItem('mr-locale',enabled?'en':'hi');location.reload()};node.append(b);
  }
  if(enabled&&node.placeholder&&Object.hasOwn(hi,node.placeholder))node.placeholder=hi[node.placeholder];
  for(const child of node.childNodes)translate(child);
 }
 const root=document.querySelector('#app');
 new MutationObserver(list=>{for(const item of list)for(const node of item.addedNodes)translate(node)}).observe(root,{childList:true,subtree:true});
 translate(root);
}
