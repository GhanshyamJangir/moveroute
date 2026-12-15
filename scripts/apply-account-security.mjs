import {readFileSync,writeFileSync,existsSync} from 'node:fs';
import {join} from 'node:path';
const root=process.cwd();
const paths=['lib/portal-api.js','public/lib/account.js','public/panels/operations.js','public/site.css'];
for(const file of paths){if(!existsSync(join(root,file)))throw Error(`Missing ${file}. Run this script from the MoveRoute main folder.`);}
const contents=new Map(paths.map(p=>[p,readFileSync(join(root,p),'utf8')]));
function replaceOnce(file,match,withText,id){let value=contents.get(file);if(value.includes(`/* ${id} */`) || (id==='SECURITY_CRYPTO' && value.includes('randomBytes,createHash} from "node:crypto"')) || (id==='ACCOUNT_IMPORT' && value.includes('import {mountPasswordRecovery}')))return;
 if(!value.includes(match))throw Error(`Could not safely patch ${file} (${id}). No project files have been modified. Please share your latest source ZIP.`);
 value=value.replace(match,withText);contents.set(file,value);}
const portal='lib/portal-api.js';
replaceOnce(portal,'import {randomUUID,randomBytes} from "node:crypto";',
 'import {randomUUID,randomBytes,createHash} from "node:crypto";', 'SECURITY_CRYPTO');
replaceOnce(portal,'async function accountRequest(db,request,action,body) {',`/* DEVICE_ROLE_LOCK */
// Best effort: Android ID is signing-key-scoped; client IDs are not tamperproof.
async function claimNativeRole(db,raw,role,accountId){
  if(role!=='customer'&&role!=='picker')return true;
  if(typeof raw!=='string'||!/^[a-zA-Z0-9._:-]{8,160}$/.test(raw))return true;
  const deviceHash=createHash('sha256').update('MoveRoute.native.v1:'+raw).digest('hex');
  const {rows}=await db.query(
    'INSERT INTO native_device_role_locks(device_hash,role,account_id) VALUES($1,$2,$3) '+
    'ON CONFLICT(device_hash) DO UPDATE SET updated_at=NOW(),account_id=EXCLUDED.account_id '+
    'WHERE native_device_role_locks.role=EXCLUDED.role RETURNING role',
    [deviceHash,role,accountId]);
  return !!rows.length;
}

async function accountRequest(db,request,action,body) {`, 'DEVICE_ROLE_LOCK');
replaceOnce(portal,'    await sendEmail({to:email,subject:\'MoveRoute account created\'',`    /* DEVICE_ROLE_REGISTER */
    if(!await claimNativeRole(db,body.deviceId,body.role,user.id)){
      await db.query('DELETE FROM accounts WHERE id=$1',[user.id]);
      return fail('This phone is already assigned to the other MoveRoute app.',409);
    }
    await sendEmail({to:email,subject:'MoveRoute account created'`, 'DEVICE_ROLE_REGISTER');
replaceOnce(portal,'  return sendSession(db,request,user);\n}\n\nasync function survey',`  /* DEVICE_ROLE_LOGIN */
  if(!await claimNativeRole(db,body.deviceId,role,user.id))return fail('This phone is already assigned to the other MoveRoute app.',409);
  return sendSession(db,request,user);
}

async function survey`, 'DEVICE_ROLE_LOGIN');
replaceOnce(portal,`  await sendEmail({to:email,subject:'Picker registration received'`,`  /* DEVICE_ROLE_PICKER_REGISTER */
  if(!await claimNativeRole(db,data.get('deviceId'),'picker',user.id)){
    await db.query('DELETE FROM accounts WHERE id=$1',[user.id]);
    return fail('This phone is already assigned to the other MoveRoute app.',409);
  }
  await sendEmail({to:email,subject:'Picker registration received'`, 'DEVICE_ROLE_PICKER_REGISTER');
// Mount auth on latest version; eye icon script remains untouched.
const acc='public/lib/account.js';
replaceOnce(acc,'import { api,action,input,handleSubmit,playBrandAnimation } from "/lib/ui.js";',
'import { api,action,input,handleSubmit,playBrandAnimation } from "/lib/ui.js";\nimport {mountPasswordRecovery} from "/lib/password-recovery.js";\nimport {nativeDeviceToken} from "/lib/native-role-lock.js";', 'ACCOUNT_IMPORT');
replaceOnce(acc,'    const form=container.querySelector("form");',`    const form=container.querySelector("form");
    /* RECOVERY_TRIGGER */
    if(!register && role!=='admin'){
      const button=document.createElement('button');
      button.type='button';button.className='text-link forgot-password-link';button.textContent='Forgot password?';
      form.appendChild(button);
      button.addEventListener('click',()=>mountPasswordRecovery(container,role,()=>draw(false)));
    }`, 'RECOVERY_TRIGGER');
// Prevent the first screen from showing role-identifying headings.
let accountSrc=contents.get(acc);
accountSrc=accountSrc.replace(":'<h2>'+roleLabel+' sign in</h2>'",":''");
accountSrc=accountSrc.replace('upload.set("role",role);','upload.set("role",role);\n        upload.set("deviceId",await nativeDeviceToken()||"");');
accountSrc=accountSrc.replace('{...data,role});','{...data,role,deviceId:await nativeDeviceToken()});');
if(!accountSrc.includes('deviceId:await nativeDeviceToken()'))throw Error('Account login structure changed, manual merge required.');
contents.set(acc,accountSrc);
const ops='public/panels/operations.js';
replaceOnce(ops,'  const notice=document.querySelector("#panel-notice");',`  const notice=document.querySelector("#panel-notice");
  /* ADMIN_USER_COUNTS */
  if(admin){
    const counter=document.createElement('div');counter.className='admin-user-counts';
    counter.setAttribute('aria-label','Registered app accounts');
    document.querySelector('#staff-nav')?.before(counter);
    async function updateAccountCounts(){
      if(!counter.isConnected)return;
      try{
        const res=await fetch('/api/admin-account-counts',{cache:'no-store'});
        if(!res.ok)return;
        const data=await res.json();
        const items=[['Customers',data.customers],['Captains',data.captains],['Approved',data.approved_captains],['Pending',data.pending_captains]];
        counter.replaceChildren(...items.map(([label,value])=>{
          const card=document.createElement('div'),num=document.createElement('strong'),description=document.createElement('small');
          num.textContent=String(value??0);description.textContent=label;card.append(num,description);return card;
        }));
      }catch{}
    }
    updateAccountCounts();
    const interval=setInterval(updateAccountCounts,60000);
    window.addEventListener('pagehide',()=>clearInterval(interval),{once:true});
  }`, 'ADMIN_USER_COUNTS');
const css='public/site.css';
let stylesheet=contents.get(css);
if(!stylesheet.includes('/* ACCOUNT_SECURITY_STYLE */'))stylesheet+='\n/* ACCOUNT_SECURITY_STYLE */\n'+readFileSync(new URL('../public/account-security.css',import.meta.url),'utf8');
contents.set(css,stylesheet);
for(const [file,source] of contents){writeFileSync(join(root,file),source);console.log('Updated',file);}
console.log('Account security patch applied.');
