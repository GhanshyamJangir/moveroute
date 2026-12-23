import {readFile} from 'node:fs/promises';
import {getDb} from '../lib/db.js';
const db=getDb();
try{
  await db.query(await readFile(new URL('../db/ride-broadcast-dispatch.sql',import.meta.url),'utf8'));
  console.log('Ride broadcast dispatch migration applied.');
}catch(error){
  console.error('Ride broadcast migration failed: '+(error.code||error.name));
  process.exitCode=1;
}finally{await db.end();}
