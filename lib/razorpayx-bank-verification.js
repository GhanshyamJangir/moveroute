const providerId=/^fav_[A-Za-z0-9]{1,100}$/;
const validationUrl='https://api.razorpay.com/v1/fund_accounts/validations';

function config(){
  const {RAZORPAYX_KEY_ID:id,RAZORPAYX_KEY_SECRET:secret,RAZORPAYX_SOURCE_ACCOUNT_NUMBER:source}=process.env;
  return /^rzp_live_[A-Za-z0-9]+$/.test(id||'')&&secret&&/^\d{8,32}$/.test(source||'')?{id,secret,source}:null;
}

export const bankVerificationEnabled=()=>Boolean(config());
const normalizeName=value=>typeof value==='string'?value.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{M}\p{N}]/gu,''):'';

export function verificationOutcome(data,bank,account){
  const id=providerId.test(data?.id||'')?data.id:null;
  if(!id||data.entity!=='fund_account.validation'||data.reference_id!==bank.version||
    (bank.validation_id&&bank.validation_id!==id))return {status:'manual_review',id:null};
  if(data.status==='created')return {status:'pending',id};
  const details=data.fund_account?.bank_account;
  const name=normalizeName(data.validation_results?.registered_name);
  const verified=data.status==='completed'&&data.validation_results?.account_status==='active'&&
    data.fund_account?.account_type==='bank_account'&&details?.account_number===account&&details.ifsc===bank.ifsc&&
    name&&name===normalizeName(bank.holder)&&name===normalizeName(bank.captainName);
  return {status:verified?'verified':'manual_review',id};
}

export async function checkBankWithRazorpayX(bank,account,user){
  const credentials=config();
  if(!credentials)throw Error('Bank verification service is unavailable.');
  const existing=bank.validation_id;
  if(existing&&!providerId.test(existing))throw Error('Invalid bank validation reference.');
  const response=await fetch(validationUrl+(existing?'/'+existing:''),{
    method:existing?'GET':'POST',
    headers:{Authorization:'Basic '+Buffer.from(credentials.id+':'+credentials.secret).toString('base64'),
      'Content-Type':'application/json'},
    redirect:'error',cache:'no-store',signal:AbortSignal.timeout(6500),
    ...(!existing?{body:JSON.stringify({
      source_account_number:credentials.source,validation_type:'penniless',reference_id:bank.version,
      fund_account:{account_type:'bank_account',bank_account:{name:bank.holder,ifsc:bank.ifsc,account_number:account},
        contact:{name:bank.holder,email:user.email,contact:user.phone,type:'employee',reference_id:user.id}}
    })}:{})
  });
  if(!response.ok)throw Error('Bank verification service is unavailable.');
  return verificationOutcome(await response.json(),{...bank,captainName:user.name},account);
}
