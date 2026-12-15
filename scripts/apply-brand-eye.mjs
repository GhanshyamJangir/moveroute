import { existsSync, readFileSync, writeFileSync, mkdirSync, copyFileSync, readdirSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
const project=process.cwd();
const scriptDir=dirname(fileURLToPath(import.meta.url));
const patchRoot=resolve(scriptDir,'..');
const assets=join(patchRoot,'assets');
const results=[];
let failures=0;

for(const role of ['customer','captain']){
 const res=join(project,'native',role,'android','app','src','main','res');
 if(!existsSync(res)){
   console.error(`MISSING ${role} Android folder: ${res}`);
   console.error(`First run from native/${role}: npx cap add android`);
   failures++;
   continue;
 }
 for(const folder of readdirSync(join(assets,role))){
   const src=join(assets,role,folder);
   const dst=join(res,folder);
   mkdirSync(dst,{recursive:true});
   for(const file of readdirSync(src))copyFileSync(join(src,file),join(dst,file));
 }
 results.push(`Installed ${role} Android launcher icons`);
}

const accountPath=join(project,'public','lib','account.js');
const cssPath=join(project,'public','site.css');
const anchor='    const form=container.querySelector("form");';
if(!existsSync(accountPath)||!existsSync(cssPath)){
 console.warn('Web project account.js/site.css not found; password eye not patched.');
 failures++;
} else {
 let js=readFileSync(accountPath,'utf8');
 if(!js.includes('password-eye-toggle')){
  if(!js.includes(anchor)){
    console.error('Login form structure changed: password eye insertion requires manual review.');
    failures++;
  } else {
    const insert=`\n    // Password visibility toggle for login and registration (Customer/Captain).\n    const passwordField=form.elements.password;\n    if(passwordField && !passwordField.parentElement.querySelector('.password-eye-toggle')){\n      const holder=passwordField.parentElement;\n      holder.classList.add('password-eye-field');\n      const eye=document.createElement('button');\n      eye.type='button';\n      eye.className='password-eye-toggle';\n      eye.setAttribute('aria-label','Show password');\n      eye.setAttribute('aria-pressed','false');\n      const drawEye=visible=>{\n        eye.innerHTML=visible\n          ? '<svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 3l18 18"/><path d="M10.6 5.1A10.6 10.6 0 0 1 12 5c5 0 9 4 10 7a12.8 12.8 0 0 1-3.2 4.7"/><path d="M6.5 6.6C4.4 8 2.8 10 2 12c1 3 5 7 10 7 1.6 0 3.1-.4 4.3-1"/></svg>'\n          : '<svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/></svg>';\n        eye.setAttribute('aria-label',visible?'Hide password':'Show password');\n        eye.setAttribute('aria-pressed',String(visible));\n      };\n      drawEye(false);\n      holder.appendChild(eye);\n      eye.addEventListener('click',()=>{\n        const visible=passwordField.type==='password';\n        passwordField.type=visible?'text':'password';\n        drawEye(visible);\n      });\n    }\n`;
    js=js.replace(anchor,anchor+insert);
    writeFileSync(accountPath,js);
    results.push('Added Show/Hide eye to password field');
  }
 } else results.push('Password eye already installed');
 let css=readFileSync(cssPath,'utf8');
 if(!css.includes('.password-eye-toggle')){
  css+=`\n/* Password show/hide button */\n.password-eye-field{position:relative}\n.password-eye-field input[type=password],.password-eye-field input[type=text]{padding-right:52px}\n.password-eye-toggle{position:absolute;right:7px;bottom:5px;width:40px;height:40px;display:grid;place-items:center;border:0;border-radius:9px;background:transparent;color:#44556c;cursor:pointer;z-index:1}\n.password-eye-toggle:hover{background:#edf1f5}\n.password-eye-toggle:focus-visible{outline:2px solid #bf8a22;outline-offset:1px}\n`;
  writeFileSync(cssPath,css);
  results.push('Added password eye CSS');
 }
}
console.log(results.join('\n'));
if(failures){console.error(`Finished with ${failures} missing requirements.`);process.exitCode=1;}
else console.log('Brand and password eye patch applied.');
