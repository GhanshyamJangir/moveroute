// Optional no-cost Firebase Cloud Messaging transport. Never log tokens or credentials.
let firebaseAppPromise;
async function getMessaging(){
  if(!process.env.FIREBASE_SERVICE_ACCOUNT_JSON)return null;
  if(!firebaseAppPromise)firebaseAppPromise=(async()=>{
    const [{initializeApp,cert,getApps},{getMessaging}]=await Promise.all([
      import('firebase-admin/app'),import('firebase-admin/messaging')]);
    let account;
    try{account=JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT_JSON);}catch{throw new Error('Invalid FIREBASE_SERVICE_ACCOUNT_JSON');}
    const app=getApps().find(a=>a.name==='moveroute-native')||initializeApp({credential:cert(account)},'moveroute-native');
    return getMessaging(app);
  })();
  return firebaseAppPromise;
}
export async function sendNativePush(db,people,title,body='',data={},offerExpiresAt=null){
  const ids=[...new Set(people.filter(Boolean).map(String))];
  if(!ids.length||!process.env.FIREBASE_SERVICE_ACCOUNT_JSON)return;
  try{
    const result=await db.query('SELECT token FROM native_device_tokens WHERE account_id=ANY($1::text[]) LIMIT 250',[ids]);
    const tokens=result.rows.map(r=>r.token);
    if(!tokens.length)return;
    const messaging=await getMessaging();
    for(let start=0;start<tokens.length;start+=100){
      const batch=tokens.slice(start,start+100);
      const remaining=offerExpiresAt?new Date(offerExpiresAt).getTime()-Date.now():null;
      if(remaining!==null&&(!Number.isFinite(remaining)||remaining<=0))return;
      const response=await messaging.sendEachForMulticast({tokens:batch,
        notification:{title:String(title).slice(0,100),body:String(body).slice(0,240)},
        data:Object.fromEntries(Object.entries(data).map(([k,v])=>[k,String(v)])),
        android:{
          priority:'high',
          ...(remaining===null?{}:{ttl:remaining}),
          notification:{sound:'default',...(remaining===null?{}:{channelId:'moveroute-ride-offers-v2',tag:'moveroute-ride-offer',sound:'ride_buzzer',visibility:'public'})}
        }});
      const invalid=[];
      response.responses.forEach((r,i)=>{
        if(!r.success&&['messaging/registration-token-not-registered','messaging/invalid-registration-token'].includes(r.error?.code))invalid.push(batch[i]);
      });
      if(response.failureCount){
        const errors=[...new Set(response.responses.filter(r=>!r.success).map(r=>r.error?.code||'unknown'))];
        console.warn('Firebase delivery failures:',response.failureCount,errors.join(','));
      }
      if(invalid.length)await db.query('DELETE FROM native_device_tokens WHERE token=ANY($1::text[])',[invalid]);
    }
  }catch(error){console.error('Firebase push failed:',error.code||error.name);}
}
