import {readFile} from 'node:fs/promises';
import {getDb} from '../lib/db.js';

const db=getDb();
try{
  await db.query(await readFile(new URL('../db/parcel-and-ride-polish.sql',import.meta.url),'utf8'));
  console.log('Parcel and ride update migration applied.');
}finally{
  await db.end();
}
