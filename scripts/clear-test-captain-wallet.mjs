import {getDb} from '../lib/db.js';
import {clearTestCaptainWallet} from '../lib/test-captain-wallet.js';

export {clearTestCaptainWallet};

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
