import {readFile} from 'node:fs/promises';
import {getDb} from '../lib/db.js';

const db=getDb();
try{
  await db.query(await readFile(new URL('../db/captain-dues-policy.sql',import.meta.url),'utf8'));
  console.log('Captain dues policy migration applied.');
}finally{
  await db.end();
}
