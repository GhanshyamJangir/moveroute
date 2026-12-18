import {getDb} from '../lib/db.js';
import {balance,inspectDuesCheckout,ledger,lockCaptain,transaction} from '../lib/ride-settlement.js';

const expectedFees=[-900,-300,-300,-300];
const expectedBalance=-5300;

export async function clearTestCaptainWallet(db,captainId,day,{apply=false,inspectCheckout=inspectDuesCheckout}={}){
  if(!/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(captainId))throw Error('Enter the Captain ID shown on the MoveRoute ID card.');
  if(!/^\d{4}-\d{2}-\d{2}$/.test(day))throw Error('Enter the test date as YYYY-MM-DD.');

  return transaction(db,async client=>{
    if(!await lockCaptain(client,captainId))throw Error('Captain account not found.');
    const {rows:[captain]}=await client.query('SELECT name FROM accounts WHERE id=$1',[captainId]);
    const {rows:entries}=await client.query(`SELECT reference,kind,amount_paise FROM captain_ledger
      WHERE captain_id=$1 AND (created_at AT TIME ZONE 'Asia/Kolkata')::date=$2::date
        AND amount_paise<0 ORDER BY id`,[captainId,day]);
    const fees=entries.filter(entry=>entry.kind==='ride_commission').map(entry=>Number(entry.amount_paise)).sort((a,b)=>a-b);
    const passes=entries.filter(entry=>entry.kind==='daily_pass');
    if(entries.length!==5||String(fees)!==String(expectedFees)||passes.length!==1||Number(passes[0].amount_paise)!==-3500){
      throw Error('Wallet entries do not match the four test ride fees and one ₹35 Ride Pass.');
    }
    const {rows:[reversed]}=await client.query(`SELECT count(*)::int AS count FROM captain_ledger
      WHERE captain_id=$1 AND kind IN ('ride_commission','daily_pass') AND reference=ANY($2::text[])`,
    [captainId,entries.map(entry=>'test-fee-reversal:'+entry.reference)]);
    const before=await balance(client,captainId);
    if(reversed.count===entries.length)return {captain:captain.name,balancePaise:before,alreadyApplied:true};
    if(reversed.count||before!==expectedBalance)throw Error(`Current balance is ${before} paise or some entries were already reversed. Review the wallet before continuing.`);

    const {rows:[order]}=await client.query(`SELECT id FROM razorpay_orders WHERE payer_id=$1
      AND purpose='commission_due' AND captured_at IS NULL AND retired_at IS NULL`,[captainId]);
    if(order&&!await inspectCheckout(order.id))throw Error('The dues checkout has a payment attempt that needs reconciliation. No adjustment was made.');
    if(apply){
      for(const entry of entries){
        await ledger(client,captainId,'test-fee-reversal:'+entry.reference,entry.kind,-Number(entry.amount_paise));
      }
      if(order)await client.query('UPDATE razorpay_orders SET retired_at=now() WHERE id=$1',[order.id]);
    }
    return {captain:captain.name,beforePaise:before,rideFeeCreditPaise:1800,ridePassCreditPaise:3500,
      afterPaise:0,retiresUnpaidCheckout:Boolean(order),applied:apply};
  });
}

if(import.meta.main){
  try{
    const [mode,id,day]=process.argv.slice(2);
    if(!['--preview','--apply'].includes(mode))throw Error('Use --preview or --apply, then enter the Captain ID and test date.');
    const db=getDb();
    try{console.log(JSON.stringify(await clearTestCaptainWallet(db,id||'',day||'',{apply:mode==='--apply'}),null,2));}
    finally{await db.end();}
  }catch(error){
    console.error(error.message);
    process.exitCode=1;
  }
}
