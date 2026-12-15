import {readFile} from 'node:fs/promises';
import {getDb} from '../lib/db.js';
const db=getDb();
try{
  await db.query(await readFile(new URL('../db/ride-drop-verification.sql',import.meta.url),'utf8'));
  console.log('Ride destination GPS verification columns ready. Existing rides unchanged.');
}catch(error){console.error('Ride drop migration failed:',error.message);process.exitCode=1;}
finally{await db.end();}
