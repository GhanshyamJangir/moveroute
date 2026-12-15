import {readFile} from 'node:fs/promises';
import {getDb} from '../lib/db.js';
const db=getDb();
try{
  await db.query(await readFile(new URL('../db/app-experience.sql',import.meta.url),'utf8'));
  console.log('App notifications and two-sided rating tables ready. Existing bookings unchanged.');
}catch(error){console.error('App experience migration failed:',error.message);process.exitCode=1;}
finally{await db.end();}
