import {readFile} from 'node:fs/promises';
import pg from 'pg';
const db=process.env.DATABASE_URL;
if(!db)throw new Error('DATABASE_URL missing');
const client=new pg.Client({connectionString:db});
try{
  await client.connect();
  const sql=await readFile(new URL('../db/captain-upi.sql',import.meta.url),'utf8');
  await client.query(sql);
  console.log('Captain UPI migration complete.');
}finally{await client.end();}
