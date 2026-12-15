import { readFileSync } from 'node:fs';
import { Pool } from 'pg';
const url=process.env.DATABASE_URL;
if(!url){console.error('DATABASE_URL missing. Run from MoveRoute repository with .env.local loaded.');process.exit(1);}
const pool=new Pool({connectionString:url,max:1});
try {await pool.query(readFileSync(new URL('../db/account-security.sql',import.meta.url),'utf8')); console.log('Account security migration complete.');}
finally{await pool.end();}
