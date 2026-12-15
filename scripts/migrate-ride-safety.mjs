import {readFileSync} from 'node:fs';
import pg from 'pg';
if(!process.env.DATABASE_URL)throw Error('DATABASE_URL missing');
const client=new pg.Client({connectionString:process.env.DATABASE_URL});
try {await client.connect();await client.query(readFileSync(new URL('../db/ride-safety.sql',import.meta.url),'utf8'));console.log('Ride safety migration successful.');} finally {await client.end();}
