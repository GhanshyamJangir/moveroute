import {readFileSync} from 'node:fs';
import pg from 'pg';
if(!process.env.DATABASE_URL)throw Error('DATABASE_URL missing. Set it locally or use the normal database migration environment.');
const client=new pg.Client({connectionString:process.env.DATABASE_URL});
try{await client.connect();await client.query(readFileSync(new URL('../db/ride-peer-chat.sql',import.meta.url),'utf8'));console.log('Ride peer chat migration complete.');}
finally{await client.end();}
