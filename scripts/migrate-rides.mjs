import {readFile} from 'node:fs/promises';
import {getDb} from '../lib/db.js';
const db=getDb();
try{
  await db.query(await readFile(new URL('../db/ride-system.sql',import.meta.url),'utf8'));
  console.log('Ride system tables created/verified. Existing moves and parcels unchanged.');
}catch(error){console.error('Ride migration failed:',error.message);process.exitCode=1;}
finally{await db.end();}
