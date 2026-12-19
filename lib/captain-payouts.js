import {clearTestCaptainWallet} from './test-captain-wallet.js';
import {bankVerificationEnabled,checkBankWithRazorpayX} from './razorpayx-bank-verification.js';
import {createCipheriv,createDecipheriv,randomBytes,randomUUID} from 'node:crypto';
import {ledger,lockCaptain,transaction} from './ride-settlement.js';

const output=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'private, no-store'}});
const fail=(error,status=422)=>output({error},status);
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const bankReference=/^[A-Z0-9][A-Z0-9/-]{5,63}$/;
const safeText=value=>typeof value==='string'?value.trim():'';
const reference=value=>safeText(value).toUpperCase();
const active=(user,role)=>user?.status==='active'&&user.role===role;
const key=()=>/^[a-f0-9]{64}$/i.test(process.env.MOVEROUTE_PAYOUT_DATA_KEY||'')
  ?Buffer.from(process.env.MOVEROUTE_PAYOUT_DATA_KEY,'hex'):null;
const bankColumns='holder,ifsc,last_four,version,verified_at,validation_status';
const payoutColumns='id,amount_paise,status,bank_holder,bank_ifsc,bank_last_four,source_label,source_last_four,utr,reversal_reference,reason,created_at,approved_at,paid_at,updated_at';

function encrypt(number,captainId,version){
  const iv=randomBytes(12);
  const cipher=createCipheriv('aes-256-gcm',key(),iv);
  cipher.setAAD(Buffer.from(captainId+':'+version));
  const content=Buffer.concat([cipher.update(number,'utf8'),cipher.final()]);
  return [iv,cipher.getAuthTag(),content].map(part=>part.toString('base64url')).join('.');
}
function decrypt(bank,captainId){
  const [iv,tag,content]=bank.encrypted_account.split('.').map(part=>Buffer.from(part,'base64url'));
  const decipher=createDecipheriv('aes-256-gcm',key(),iv);
  decipher.setAAD(Buffer.from(captainId+':'+bank.version));
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(content),decipher.final()]).toString('utf8');
}

export async function payoutBalance(db,id){
  const {rows:[row]}=await db.query(`WITH earnings AS (
    SELECT l.amount_paise+COALESCE((
      SELECT sum(refund.amount_paise)
      FROM razorpay_refunds f JOIN captain_ledger refund
      ON refund.captain_id=l.captain_id AND refund.reference=f.id AND refund.kind='payment_refund'
      WHERE f.order_id=l.reference
    ),0) AS net,s.ledger_id IS NOT NULL AS settled
    FROM captain_ledger l LEFT JOIN captain_earnings_settlements s ON s.ledger_id=l.id
    WHERE l.captain_id=$1 AND l.kind='online_ride_earnings'
  )
  SELECT
    (SELECT COALESCE(sum(amount_paise),0) FROM captain_ledger WHERE captain_id=$1) AS balance,
    (SELECT COALESCE(sum(GREATEST(net,0)) FILTER (WHERE NOT settled),0) FROM earnings) AS uncleared,
    (SELECT COALESCE(sum(GREATEST(net,0)) FILTER (WHERE settled),0) FROM earnings) AS cleared,
    (SELECT COALESCE(sum(amount_paise),0) FROM captain_payouts WHERE captain_id=$1 AND status='paid') AS paid,
    (SELECT COALESCE(sum(amount_paise),0) FROM captain_payouts WHERE captain_id=$1 AND status IN ('requested','approved')) AS reserved`,[id]);
  const balancePaise=Number(row.balance),pendingSettlementPaise=Number(row.uncleared),reservedPaise=Number(row.reserved);
  const settledAvailablePaise=Math.max(0,Math.min(balancePaise-pendingSettlementPaise,Number(row.cleared)-Number(row.paid)));
  return {balancePaise,pendingSettlementPaise,reservedPaise,settledAvailablePaise,
    withdrawablePaise:Math.max(0,settledAvailablePaise-reservedPaise)};
}

async function verifyCaptainBank(db,user,version){
  const bank=await transaction(db,async client=>{
    if(!await lockCaptain(client,user.id))return null;
    const {rows:[current]}=await client.query('SELECT * FROM captain_bank_accounts WHERE captain_id=$1 AND version=$2',
      [user.id,version]);
    if(!current||current.verified_at)return null;
    if(current.validation_status==='pending'&&current.validation_id)return current;
    if(current.validation_status||Date.parse(current.validation_attempted_at)>Date.now()-1800000)return null;
    await client.query(`UPDATE captain_bank_accounts SET validation_status='submitting',validation_attempted_at=now()
      WHERE captain_id=$1 AND version=$2`,[user.id,version]);
    return current;
  });
  if(!bank)return {verification:'awaiting_review'};
  let outcome;
  try{
    outcome=await checkBankWithRazorpayX(bank,decrypt(bank,user.id),user);
  }catch{
    if(bank.validation_id)return {verification:'pending'};
    outcome={status:'manual_review',id:null};
  }
  const {rows:[saved]}=await db.query(`UPDATE captain_bank_accounts SET validation_status=$3,validation_id=$4,
    verified_at=CASE WHEN $3='verified' THEN now() ELSE verified_at END
    WHERE captain_id=$1 AND version=$2 AND verified_at IS NULL AND validation_status IN ('submitting','pending')
    RETURNING validation_status`,[user.id,version,outcome.status,outcome.id]);
  return {verification:saved?.validation_status||'awaiting_review'};
}

export async function captainCashout(db,user,body){
  if(!active(user,'picker'))return fail('Captain sign-in required.',403);
  if(!body){
    const [totals,{rows:[bank]},{rows:payouts},{rows:[source]}]=await Promise.all([
      payoutBalance(db,user.id),
      db.query('SELECT '+bankColumns+' FROM captain_bank_accounts WHERE captain_id=$1',[user.id]),
      db.query('SELECT '+payoutColumns+' FROM captain_payouts WHERE captain_id=$1 ORDER BY created_at DESC LIMIT 30',[user.id]),
      db.query('SELECT id FROM main_payout_bank WHERE id=1')
    ]);
    return output({...totals,bank,payouts,bankSetupAvailable:Boolean(key()),automaticBankVerification:bankVerificationEnabled(),withdrawalEnabled:Boolean(key()&&source)});
  }
  if(body.action==='verify-bank'){
    if(!key()||!bankVerificationEnabled())return fail('Auto verification is unavailable. Main can verify your bank details.',503);
    if(typeof body.version!=='string'||!uuid.test(body.version))return fail('Invalid bank details version.');
    return output({ok:true,...await verifyCaptainBank(db,user,body.version)});
  }
  let autoVerifyVersion;
  const response=await transaction(db,async client=>{
    if(!await lockCaptain(client,user.id))return fail('Captain account unavailable.',409);
    const {rows:[open]}=await client.query("SELECT id,status FROM captain_payouts WHERE captain_id=$1 AND status IN ('requested','approved')",[user.id]);
    if(body.action==='cancel'){
      if(!open||body.id!==open.id||open.status!=='requested')return fail('Only a request awaiting approval can be cancelled.',409);
      await client.query("UPDATE captain_payouts SET status='rejected',reason='Cancelled by Captain',closed_by=$2,updated_at=now() WHERE id=$1",[open.id,user.id]);
      return output({ok:true});
    }
    if(!key())return fail('Bank withdrawals are temporarily unavailable.',503);
    if(body.action==='save-bank'){
      if(open)return fail('Resolve the current withdrawal first.',409);
      const holder=safeText(body.holder),ifsc=reference(body.ifsc),number=safeText(body.account);
      if(holder.length<2||holder.length>120||!/^[A-Z]{4}0[A-Z0-9]{6}$/.test(ifsc)||!/^\d{8,20}$/.test(number)||number!==safeText(body.confirmAccount)){
        return fail('Enter the account holder, valid IFSC and matching bank account numbers.');
      }
      const {rows:[current]}=await client.query('SELECT * FROM captain_bank_accounts WHERE captain_id=$1',[user.id]);
      if(current&&holder===current.holder&&ifsc===current.ifsc&&number===decrypt(current,user.id)){
        if(!current.verified_at&&body.autoVerify==='yes'&&bankVerificationEnabled())autoVerifyVersion=current.version;
        return output({ok:true,verification:current.verified_at?'verified':'awaiting_review'});
      }
      const version=randomUUID();
      await client.query(`INSERT INTO captain_bank_accounts(captain_id,holder,ifsc,last_four,encrypted_account,version)
        VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT(captain_id) DO UPDATE SET holder=EXCLUDED.holder,ifsc=EXCLUDED.ifsc,
        last_four=EXCLUDED.last_four,encrypted_account=EXCLUDED.encrypted_account,version=EXCLUDED.version,
        verified_by=NULL,verified_at=NULL,validation_id=NULL,validation_status=NULL,updated_at=now()`,
        [user.id,holder,ifsc,number.slice(-4),encrypt(number,user.id,version),version]);
      if(body.autoVerify==='yes'&&bankVerificationEnabled())autoVerifyVersion=version;
      return output({ok:true,verification:'awaiting_review'});
    }
    if(body.action!=='withdraw')return fail('Unknown withdrawal action.');
    const amount=body.amountPaise;
    if(!Number.isSafeInteger(amount)||amount<1||!uuid.test(body.id||''))return fail('Enter a valid withdrawal amount.');
    const {rows:[existing]}=await client.query('SELECT id FROM captain_payouts WHERE id=$1 AND captain_id=$2 AND amount_paise=$3',[body.id,user.id,amount]);
    if(existing)return output({ok:true,id:existing.id});
    if(open)return fail('Resolve the current withdrawal first.',409);
    const {rows:[bank]}=await client.query('SELECT '+bankColumns+' FROM captain_bank_accounts WHERE captain_id=$1',[user.id]);
    if(!bank?.verified_at)return fail('Add a bank account and wait for Main verification.',409);
    const {rows:[source]}=await client.query('SELECT id FROM main_payout_bank WHERE id=1');
    if(!source)return fail('Main payout bank has not been configured yet.',409);
    const totals=await payoutBalance(client,user.id);
    if(amount>totals.withdrawablePaise)return fail('This amount exceeds your available settled balance.',409);
    await client.query(`INSERT INTO captain_payouts(id,captain_id,amount_paise,bank_version,bank_holder,bank_ifsc,bank_last_four)
      VALUES($1,$2,$3,$4,$5,$6,$7)`,[body.id,user.id,amount,bank.version,bank.holder,bank.ifsc,bank.last_four]);
    return output({ok:true,id:body.id},201);
  });
  return autoVerifyVersion?output({ok:true,...await verifyCaptainBank(db,user,autoVerifyVersion)}):response;
}

export async function adminPayouts(db,user,body){
  if(!active(user,'admin'))return fail('Main admin sign-in required.',403);
  if(!body){
    const [{rows:[source]},{rows:banks},{rows:earnings},{rows:payouts},{rows:dues}]=await Promise.all([
      db.query('SELECT label,last_four FROM main_payout_bank WHERE id=1'),
      db.query(`SELECT b.captain_id,b.holder,b.ifsc,b.last_four,b.version,a.name
        FROM captain_bank_accounts b JOIN accounts a ON a.id=b.captain_id
        WHERE b.verified_at IS NULL AND a.deleted_at IS NULL ORDER BY b.updated_at LIMIT 40`),
      db.query(`SELECT l.id,l.reference,l.amount_paise,l.created_at,a.name,o.payment_id
        FROM captain_ledger l JOIN accounts a ON a.id=l.captain_id
        LEFT JOIN razorpay_orders o ON o.id=l.reference
        LEFT JOIN captain_earnings_settlements s ON s.ledger_id=l.id
        WHERE l.kind='online_ride_earnings' AND l.amount_paise>0 AND s.ledger_id IS NULL
          AND (o.payment_id IS NULL OR o.amount_paise>(SELECT COALESCE(sum(amount_paise),0) FROM razorpay_refunds WHERE order_id=o.id))
        ORDER BY l.id LIMIT 40`),
      db.query(`SELECT p.*,a.name FROM (SELECT ${payoutColumns},captain_id FROM captain_payouts
        ORDER BY (status IN ('requested','approved')) DESC,created_at DESC LIMIT 75) p JOIN accounts a ON a.id=p.captain_id
        ORDER BY (p.status IN ('requested','approved')) DESC,p.created_at DESC`),
      db.query(`SELECT a.name,o.id,o.amount_paise,o.payment_id,o.captured_at,
        (SELECT COALESCE(sum(amount_paise),0) FROM razorpay_refunds WHERE order_id=o.id) AS refunded_paise
        FROM razorpay_orders o JOIN accounts a ON a.id=o.payer_id
        WHERE o.purpose='commission_due' AND o.captured_at IS NOT NULL
        ORDER BY o.captured_at DESC LIMIT 50`)
    ]);
    return output({source,banks,earnings,payouts,dues,bankSetupAvailable:Boolean(key())});
  }
  const {action,id,version}=body;
  if(action==='preview-test-wallet-reset'||action==='apply-test-wallet-reset'){
    try{
      const result=await clearTestCaptainWallet(db,'9d21dc93-88c7-4d89-83ec-65bf2f8ea9a4','2026-12-17',{
        apply:action==='apply-test-wallet-reset'
      });
      return output(result);
    }catch(error){
      if(error.code)throw error;
      const message=error.message.startsWith('Set RAZORPAY_KEY_ID')
        ?'The Razorpay payment keys are missing from the Vercel Production deployment.'
        :error.message;
      return fail(message,409);
    }
  }
  if(action==='save-source'){
    const label=safeText(body.label),lastFour=safeText(body.lastFour);
    if(label.length<2||label.length>80||!/^\d{4}$/.test(lastFour))return fail('Enter the Main bank label and its last four digits.');
    await db.query(`INSERT INTO main_payout_bank(id,label,last_four,updated_by) VALUES(1,$1,$2,$3)
      ON CONFLICT(id) DO UPDATE SET label=EXCLUDED.label,last_four=EXCLUDED.last_four,updated_by=EXCLUDED.updated_by,updated_at=now()`,[label,lastFour,user.id]);
    return output({ok:true});
  }
  if(action==='settle-batch'){
    const ref=reference(body.reference),ids=body.ids;
    if(!bankReference.test(ref)||!Array.isArray(ids)||!ids.length||ids.length>40||
      new Set(ids).size!==ids.length||ids.some(id=>typeof id!=='string'||!/^\d{1,18}$/.test(id)))return fail('Select up to 40 earnings and enter the verified bank settlement reference.');
    return transaction(db,async client=>{
      const {rows:[result]}=await client.query(`WITH eligible AS (
        SELECT l.id FROM captain_ledger l JOIN razorpay_orders o ON o.id=l.reference
        LEFT JOIN captain_earnings_settlements s ON s.ledger_id=l.id
        WHERE l.id=ANY($1::bigint[]) AND l.kind='online_ride_earnings' AND l.amount_paise>0 AND o.captured_at IS NOT NULL
          AND o.amount_paise>(SELECT COALESCE(sum(amount_paise),0) FROM razorpay_refunds WHERE order_id=o.id)
          AND (s.ledger_id IS NULL OR s.bank_reference=$2)
      ), saved AS (
        INSERT INTO captain_earnings_settlements(ledger_id,bank_reference,confirmed_by)
        SELECT id,$2,$3 FROM eligible WHERE (SELECT count(*) FROM eligible)=cardinality($1::bigint[])
        ON CONFLICT(ledger_id) DO UPDATE SET ledger_id=EXCLUDED.ledger_id
        WHERE captain_earnings_settlements.bank_reference=EXCLUDED.bank_reference RETURNING ledger_id
      ) SELECT count(*)::int AS count FROM saved`,[ids,ref,user.id]);
      // A concurrent reconciliation can change one selection after the eligibility snapshot.
      if(result.count>0&&result.count!==ids.length)throw Error('Selected earnings changed. Refresh and verify the batch before retrying.');
      return result.count===ids.length?output({ok:true,count:result.count}):fail('Some rows are no longer eligible for this settlement. Refresh and verify the selection.',409);
    }).catch(error=>{
      if(error.code)throw error;
      return fail(error.message,409);
    });
  }
  if(action==='approve-batch'){
    const ids=body.ids;
    if(!Array.isArray(ids)||!ids.length||ids.length>30||new Set(ids).size!==ids.length||ids.some(id=>typeof id!=='string'||!uuid.test(id)))return fail('Select up to 30 withdrawal requests.');
    // Each request uses the existing balance, bank version and state checks.
    let approved=0;
    for(const id of ids){
      const response=await adminPayouts(db,user,{action:'approve',id});
      if(response.ok)approved++;
    }
    return output({ok:true,count:approved,skipped:ids.length-approved});
  }
  if(action==='clear-earnings'){
    const ref=reference(body.reference);
    if(typeof id!=='string'||!/^[1-9]\d{0,17}$/.test(id)||!bankReference.test(ref))return fail('Enter a valid bank settlement reference.');
    const result=await db.query(`INSERT INTO captain_earnings_settlements(ledger_id,bank_reference,confirmed_by)
      SELECT id,$2,$3 FROM captain_ledger WHERE id=$1 AND kind='online_ride_earnings' AND amount_paise>0
      ON CONFLICT(ledger_id) DO UPDATE SET ledger_id=EXCLUDED.ledger_id
      WHERE captain_earnings_settlements.bank_reference=EXCLUDED.bank_reference RETURNING ledger_id`,[id,ref,user.id]);
    return result.rows.length?output({ok:true}):fail('Earnings not found or already reconciled with another reference.',409);
  }
  if(typeof id!=='string'||!uuid.test(id))return fail('Invalid ID.');
  if(['review-bank','verify-bank'].includes(action)){
    if(!key())return fail('Bank verification is unavailable until the payout data key is configured.',503);
    return transaction(db,async client=>{
      await lockCaptain(client,id);
      const {rows:[bank]}=await client.query('SELECT * FROM captain_bank_accounts WHERE captain_id=$1',[id]);
      if(!bank||version!==bank.version)return fail('The Captain changed their bank details. Refresh and review again.',409);
      const account=decrypt(bank,id);
      if(action==='review-bank')return output({account});
      if(body.confirmLastFour!==bank.last_four)return fail('Confirm the account’s last four digits.');
      await client.query(`UPDATE captain_bank_accounts SET verified_at=now(),verified_by=$2
        WHERE captain_id=$1 AND verified_at IS NULL`,[id,user.id]);
      return output({ok:true});
    });
  }
  if(!['approve','view-destination','record-paid','reject','record-reversal'].includes(action))return fail('Unknown payout action.');
  try{
    return await transaction(db,async client=>{
      const {rows:[owner]}=await client.query('SELECT captain_id FROM captain_payouts WHERE id=$1',[id]);
      if(!owner||!await lockCaptain(client,owner.captain_id))return fail('Payout not found.',404);
      const captainId=owner.captain_id;
      const {rows:[payout]}=await client.query('SELECT * FROM captain_payouts WHERE id=$1 FOR UPDATE',[id]);
      if(action==='approve'||action==='view-destination'){
        if(!key())return fail('Bank payout setup is unavailable.',503);
        const {rows:[bank]}=await client.query('SELECT * FROM captain_bank_accounts WHERE captain_id=$1',[captainId]);
        if(bank?.version!==payout.bank_version||!bank.verified_at)return fail('Verify the Captain bank account again.',409);
        const account=decrypt(bank,captainId);
        if(action==='view-destination'){
          if(payout.status!=='approved')return fail('Approve the payout first.',409);
          return output({account});
        }
        if(payout.status!=='requested')return fail('This request has already been reviewed.',409);
        const {rows:[source]}=await client.query('SELECT label,last_four FROM main_payout_bank WHERE id=1');
        if(!source)return fail('Set the Main funding bank first.',409);
        if(Number(payout.amount_paise)>(await payoutBalance(client,captainId)).settledAvailablePaise){
          return fail('The settled balance no longer covers this request. Reject it and let the Captain request again.',409);
        }
        await client.query(`UPDATE captain_payouts SET status='approved',approved_by=$2,approved_at=now(),updated_at=now(),
          source_label=$3,source_last_four=$4 WHERE id=$1`,[id,user.id,source.label,source.last_four]);
        return output({ok:true});
      }

      const ref=reference(body.reference),reason=safeText(body.reason);
      const amount=Number(payout.amount_paise);
      if(action==='record-paid'){
        if(!bankReference.test(ref))return fail('Enter the bank transfer UTR or reference.');
        if(payout.status==='paid'&&payout.utr===ref)return output({ok:true});
        if(payout.status!=='approved')return fail('Only approved payouts can be recorded as paid.',409);
        if(body.amountPaise!==amount)return fail('Confirm the transferred amount exactly.');
        await client.query(`UPDATE captain_payouts SET status='paid',utr=$2,paid_by=$3,paid_at=now(),updated_at=now()
          WHERE id=$1`,[id,ref,user.id]);
        await ledger(client,captainId,id,'bank_payout',-amount);
        return output({ok:true});
      }
      if(reason.length<3||reason.length>200)return fail('Enter a reason between 3 and 200 characters.');
      if(action==='reject'){
        if(!['requested','approved'].includes(payout.status))return fail('This request can no longer be rejected.',409);
        if(payout.status==='approved'&&body.noTransfer!==true)return fail('Confirm the bank transfer was never submitted.');
        await client.query("UPDATE captain_payouts SET status='rejected',reason=$2,closed_by=$3,updated_at=now() WHERE id=$1",[id,reason,user.id]);
        return output({ok:true});
      }
      if(!bankReference.test(ref)||payout.utr===ref)return fail('Enter the bank return reference.');
      if(payout.status==='reversed'&&payout.reversal_reference===ref)return output({ok:true});
      if(payout.status!=='paid')return fail('Only paid payouts can be reversed.',409);
      await client.query(`UPDATE captain_payouts SET status='reversed',reversal_reference=$2,reason=$3,closed_by=$4,updated_at=now()
        WHERE id=$1`,[id,ref,reason,user.id]);
      await ledger(client,captainId,id,'bank_payout_reversal',amount);
      return output({ok:true});
    });
  }catch(error){
    if(error.code==='23505')return fail('This bank reference was already used.',409);
    throw error;
  }
}
