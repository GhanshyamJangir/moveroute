import {readFile} from 'node:fs/promises';
import {getDb} from '../lib/db.js';
const db=getDb();
try{
  const sql=await readFile(new URL('../db/ride-night-fare.sql',import.meta.url),'utf8');
  await db.query(sql);
  console.log('Ride night pricing migration applied successfully.');
}catch(error){
  console.error('Night pricing migration failed: '+(error.code||error.name));
  process.exitCode=1;
}finally{await db.end();}
