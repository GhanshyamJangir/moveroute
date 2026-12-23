import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {handleRideRequest} from '../lib/ride-api.js';

const id='RD-1234567890ABCDEF',captain='captain-id';
const request=new Request('https://moveroute.test/api/ride-focus?nativeOffer=1',{headers:{cookie:'moveroute_session='+'a'.repeat(64)}});
const expires=()=>new Date(Date.now()+30000).toISOString();
function fixture({role='picker',status='offered',expired=false,detail=true,online=true}={}){
  const offer={id,status,offer_expires_at:expired?new Date(Date.now()-1000).toISOString():expires()};
  const details={...offer,vehicle_type:'bike',pickup_address:'Pickup',pickup_landmark:'Gate 2',drop_address:'Drop',distance_km:'3.4',
    fare:'40',commission:'7',base_commission:'7',wait_fee_paise:0,night_surcharge_paise:0,payment_method:'cash',payment_status:'pending',
    customer_phone:'private',customer_name:'private',pickup_code_encrypted:'private'};
  const queries=[];
  return {queries,query:async(sql,args)=>{
    if(sql.startsWith('SELECT a.id'))return {rows:[{id:captain,role,status:'active'}]};
    queries.push(sql);
    if(sql.includes('FROM rides r JOIN ride_offers o ON o.ride_id=r.id JOIN accounts a ON a.id=o.captain_id')){
      assert.deepEqual(args,[id,captain]);
      assert.match(sql,/o\.captain_id=\$2[\s\S]*r\.status='offered' AND o\.decision='offered' AND o\.expires_at>now\(\) AND a\.captain_online=true/);
      assert.doesNotMatch(sql,/customer_phone|customer_name|pickup_code/);
      return {rows:detail&&online?[details]:[]};
    }
    assert.deepEqual(args,[captain]);
    return {rows:[offer]};
  }};
}

test('Native offer shows the same current fare, earnings, route and timer without contact or OTP data',async()=>{
  const db=fixture(),response=await handleRideRequest(request,'ride-focus',db);
  assert.equal(response.status,200);
  const body=await response.json();
  assert.deepEqual(body.nativeOffer,{id,vehicleType:'bike',pickup:'Pickup',landmark:'Gate 2',drop:'Drop',distanceKm:3.4,farePaise:4000,earningsPaise:3300,prepaid:false});
  assert.ok(body.offerRemainingMs>28000&&body.offerRemainingMs<=30000);
  assert.doesNotMatch(JSON.stringify(body.nativeOffer),/private|customer_phone|pickup_code/);
  assert.equal(db.queries.length,2);
});

test('Native offer is unavailable after expiry, acceptance, offline or lost assignment; customer receives no popup data',async()=>{
  for(const setup of [{expired:true},{status:'accepted'},{online:false},{detail:false}]){
    const body=await (await handleRideRequest(request,'ride-focus',fixture(setup))).json();
    assert.equal(body.nativeOffer,null);
    assert.equal(body.offerRemainingMs,0);
  }
  for(const role of ['customer','admin']){
    const db=fixture({role});
    const response=await handleRideRequest(request,'ride-focus',db);
    assert.equal(response.status,role==='admin'?401:200);
    assert.equal((await response.json()).nativeOffer,undefined);
    assert.ok(db.queries.length<=1);
  }
});

test('Native popup defaults on with OS permission, uses the authenticated action endpoint and secure lock screen, and retains notification fallback',()=>{
  const base='native/captain/android/app/src/main/';
  const java=base+'java/in/moveroute/captain/';
  const manifest=readFileSync(base+'AndroidManifest.xml','utf8'),
    popup=readFileSync(java+'CaptainOfferPopup.java','utf8'),
    activity=readFileSync(java+'CaptainOfferActivity.java','utf8'),
    session=readFileSync(java+'CaptainOfferSession.java','utf8'),
    panel=readFileSync(java+'CaptainOfferPanel.java','utf8'),
    alert=readFileSync(java+'CaptainOfferAlert.java','utf8'),
    service=readFileSync(java+'CaptainTrackingService.java','utf8');
  assert.match(manifest,/CaptainOfferActivity"[\s\S]*?android:exported="false"/);
  assert.match(manifest,/android.permission.SYSTEM_ALERT_WINDOW/);
  assert.match(manifest,/android.permission.USE_FULL_SCREEN_INTENT/);
  assert.match(popup,/getBoolean\("overlay",true\)&&Settings.canDrawOverlays/);
  assert.match(popup,/TYPE_APPLICATION_OVERLAY/);
  assert.match(popup,/!locked\(app\)/);
  assert.match(popup,/canUseFullScreenIntent/);
  assert.match(popup,/getBoolean\("lockscreen",true\)/);
  assert.match(activity,/setShowWhenLocked\(true\)/);
  assert.match(activity,/requestDismissKeyguard/);
  assert.match(panel,/button\("Swipe to accept"/);
  assert.match(panel,/progress>=\.55f.*performClick/);
  assert.match(panel,/accept\.setOnClickListener.*response\.choose\("accept"\)/);
  assert.match(panel,/button\("Decline"/);
  // Same assigned pickup, landmark and drop-off appear on both presentations.
  assert.match(panel,/from\.setText\(offer\.pickup\+\(offer\.landmark\.isEmpty\(\)\?"":"\\n"\+offer\.landmark\)\);/);
  assert.match(panel,/to\.setText\(offer\.drop\);/);
  assert.doesNotMatch(panel,/Unlock to view|boolean locked/);
  assert.equal((activity.match(/panel\.render\(offer\);/g)||[]).length,2);
  assert.equal((popup.match(/panel\.render\(offer\);/g)||[]).length,2);
  assert.match(activity,/if\(CaptainOfferPopup\.locked\(this\)\)/);
  assert.match(session,/connect\("\/api\/ride-action",offer.session\)/);
  assert.match(session,/offer.session.equals\(CaptainTrackingService.readSession\(\)\)/);
  assert.match(session,/lock.isKeyguardLocked\(\)/);
  assert.match(alert,/builder.setFullScreenIntent\(fullScreen,true\)/);
  assert.match(alert,/PendingIntent.FLAG_IMMUTABLE/);
  assert.match(service,/CaptainOfferAlert.show\(this,remaining\)/);
  assert.match(service,/CaptainOfferAlert.show\(this,remaining,offer\)/);
  assert.match(service,/CaptainOfferSession.clear\(this\)/);
});
