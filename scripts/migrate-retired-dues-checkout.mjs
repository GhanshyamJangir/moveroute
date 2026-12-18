import {readFile} from 'node:fs/promises';
import {getDb} from '../lib/db.js';

const db=getDb();
try{
  await db.query(await readFile(new URL('../db/retired-dues-checkout.sql',import.meta.url),'utf8'));
  console.log('Dues checkout migration applied.');
}finally{
  await db.end();
}
