import {readFile} from 'node:fs/promises';
import {getDb} from '../lib/db.js';

const db=getDb();
try{
  await db.query(await readFile(new URL('../db/captain-payouts.sql',import.meta.url),'utf8'));
  console.log('Captain payouts migration applied.');
}finally{
  await db.end();
}
