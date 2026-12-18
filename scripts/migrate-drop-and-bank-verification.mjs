import {readFile} from 'node:fs/promises';
import {getDb} from '../lib/db.js';

const db=getDb();
try{
  await db.query(await readFile(new URL('../db/drop-and-bank-verification.sql',import.meta.url),'utf8'));
  console.log('Drop completion and bank verification migration applied.');
}finally{
  await db.end();
}
