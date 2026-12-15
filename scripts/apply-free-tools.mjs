import {readFile,writeFile,access} from 'node:fs/promises';
import {join} from 'node:path';
const root=process.cwd();
const file=join(root,'public','site.js');
try{await access(join(root,'public','lib','rides.js'));await access(file);}catch{console.error('Run from the MoveRoute repository root. No changes made.');process.exit(1);}
let js=await readFile(file,'utf8');
const imports=`\n/* MoveRoute free trip tools */\nimport '/mr-free-tools.js';\n`;
if(!js.includes("import '/mr-free-tools.js'")){js=imports+js;await writeFile(file,js);console.log('Added free trip tools to site.js');}
else console.log('Already installed. No duplicate imports.');
// CSS loaded from the JS module by creating one stylesheet link, to avoid replacing existing site CSS.
let addon=await readFile(join(root,'public','mr-free-tools.js'),'utf8');
const css=`\nif(!document.querySelector('link[data-mr-free-tools]')){const l=document.createElement('link');l.rel='stylesheet';l.href='/mr-free-tools.css';l.dataset.mrFreeTools='true';document.head.append(l);}\n`;
if(!addon.includes('data-mr-free-tools')){addon=css+addon;await writeFile(join(root,'public','mr-free-tools.js'),addon);}
console.log('Free tools installer finished.');
