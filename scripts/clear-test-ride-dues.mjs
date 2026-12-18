import {getDb} from '../lib/db.js';
import {balance,ledger,lockCaptain} from '../lib/ride-settlement.js';

export async function clearTestRideDues(db,rideIds,expectedPaise,{apply=false}={}){
  if(!rideIds.length||rideIds.some(id=>!/^RD-[A-F0-9]{16}$/.test(id))||new Set(rideIds).size!==rideIds.length){
    throw Error('Provide the distinct RD-… IDs of the test rides.');
  }
  if(!Number.isSafeInteger(expectedPaise)||expectedPaise<=0)throw Error('Provide the expected due as a positive number of paise.');

  const client=await db.connect();
  try{
    await client.query('BEGIN');
    const {rows:rides}=await client.query(`SELECT id,captain_id FROM rides
      WHERE id=ANY($1::text[]) AND status='completed' AND payment_status='collected'
        AND payment_method IN ('cash','upi')
      ORDER BY id FOR UPDATE`,[rideIds]);
    const captainId=rides[0]?.captain_id;
    if(!captainId||rides.length!==rideIds.length||rides.some(ride=>ride.captain_id!==captainId)){
      throw Error('Every ride must be a completed Cash or Direct UPI ride for the same Captain.');
    }
    if(!await lockCaptain(client,captainId))throw Error('Captain account not found.');

    const {rows:fees}=await client.query(`SELECT reference,amount_paise FROM captain_ledger
      WHERE captain_id=$1 AND kind='ride_commission' AND amount_paise<0 AND reference=ANY($2::text[])
      ORDER BY reference`,[captainId,rideIds]);
    if(fees.length!==rideIds.length)throw Error('A platform fee debit is missing for one of the selected rides.');
    const references=fees.map(fee=>'test-fee-reversal:'+fee.reference);
    const {rows:[reversed]}=await client.query(`SELECT count(*)::int AS count FROM captain_ledger
      WHERE captain_id=$1 AND kind='ride_commission' AND reference=ANY($2::text[])`,[captainId,references]);
    const before=await balance(client,captainId);
    if(reversed.count===fees.length){
      await client.query('COMMIT');
      return {captainId,balancePaise:before,alreadyApplied:true};
    }
    if(reversed.count)throw Error('Some selected rides have already been reversed. Review the wallet history first.');

    const credit=fees.reduce((sum,fee)=>sum-Number(fee.amount_paise),0);
    if(before!==-expectedPaise||credit!==expectedPaise){
      throw Error(`Current balance is ${before} paise and selected test fees total ${credit} paise. Both must match the requested reset to zero.`);
    }
    const {rows:[checkout]}=await client.query(`SELECT id FROM razorpay_orders
      WHERE payer_id=$1 AND purpose='commission_due' AND captured_at IS NULL`,[captainId]);
    if(checkout)throw Error('A Razorpay dues checkout is still open. Reconcile it before reversing test fees.');

    if(apply){
      for(const fee of fees)await ledger(client,captainId,'test-fee-reversal:'+fee.reference,'ride_commission',-Number(fee.amount_paise));
    }
    await client.query('COMMIT');
    return {captainId,rideIds,beforePaise:before,creditPaise:credit,afterPaise:before+credit,applied:apply};
  }catch(error){
    await client.query('ROLLBACK');
    throw error;
  }finally{client.release();}
}

if(import.meta.main){
  try{
    const [mode,expectedPaise,...rideIds]=process.argv.slice(2);
    if(!['--preview','--apply'].includes(mode))throw Error('Usage: clear-test-ride-dues.mjs --preview|--apply EXPECTED_DUE_PAISE RIDE_ID [RIDE_ID ...]');
    const db=getDb();
    try{console.log(JSON.stringify(await clearTestRideDues(db,rideIds,Number(expectedPaise),{apply:mode==='--apply'}),null,2));}
    finally{await db.end();}
  }catch(error){
    console.error(error.message);
    process.exitCode=1;
  }
}
