import test from 'node:test';
import assert from 'node:assert/strict';
import {checkBankWithRazorpayX,verificationOutcome} from '../lib/razorpayx-bank-verification.js';

const bank={holder:'Test Captain',captainName:'Test Captain',ifsc:'SBIN0001234',version:'test-version'};
const account='001234567890';
const provider={
  id:'fav_Mock1',entity:'fund_account.validation',reference_id:bank.version,status:'completed',
  validation_results:{account_status:'active',registered_name:'TEST CAPTAIN'},
  fund_account:{account_type:'bank_account',bank_account:{account_number:account,ifsc:bank.ifsc}}
};

test('Automatic verification requires a completed, active account that matches the Captain and saved destination',()=>{
  assert.equal(verificationOutcome(provider,bank,account).status,'verified');
  assert.equal(verificationOutcome({...provider,status:'created'},bank,account).status,'pending');
  assert.equal(verificationOutcome({...provider,status:'failed'},bank,account).status,'manual_review');
  assert.equal(verificationOutcome(provider,{...bank,captainName:'Other Captain'},account).status,'manual_review');
  assert.equal(verificationOutcome(provider,bank,'123456789000').status,'manual_review');
  assert.equal(verificationOutcome(provider,{...bank,version:'new-version'},account).status,'manual_review');
  assert.equal(verificationOutcome(provider,{...bank,validation_id:'fav_Other'},account).status,'manual_review');
});

test('RazorpayX requests penniless verification and reads pending results without a second POST',async t=>{
  for(const [key,value] of Object.entries({RAZORPAYX_KEY_ID:'rzp_live_fixture',RAZORPAYX_KEY_SECRET:'mock',RAZORPAYX_SOURCE_ACCOUNT_NUMBER:'1234567890'})){
    const old=process.env[key];
    process.env[key]=value;
    t.after(()=>{if(old===undefined)delete process.env[key];else process.env[key]=old;});
  }
  const requests=[];
  t.mock.method(globalThis,'fetch',async (url,options)=>{
    requests.push([url,options]);
    return Response.json({...provider,status:options.method==='POST'?'created':'completed'});
  });
  const user={id:'captain-id',name:'Test Captain',email:'captain@example.test',phone:'9999999999'};
  assert.equal((await checkBankWithRazorpayX(bank,account,user)).status,'pending');
  assert.equal((await checkBankWithRazorpayX({...bank,validation_id:provider.id},account,user)).status,'verified');
  const payload=JSON.parse(requests[0][1].body);
  assert.equal(payload.validation_type,'penniless');
  assert.equal(payload.fund_account.bank_account.account_number,account);
  assert.equal(requests[1][1].method,'GET');
  assert.ok(requests[1][0].endsWith('/'+provider.id));
  assert.equal(requests[1][1].body,undefined);
});
