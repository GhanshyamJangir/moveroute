import pg from 'pg';
import {readFileSync} from 'node:fs';
if(!process.env.DATABASE_URL)throw new Error('DATABASE_URL missing; run with --env-file-if-exists=.env.local');
const pool=new pg.Pool({connectionString:process.env.DATABASE_URL,ssl:process.env.PGSSLMODE==='disable'?false:undefined});
try{await pool.query(readFileSync(new URL('../db/native-devices.sql',import.meta.url),'utf8'));console.log('Native device token table ready.');}finally{await pool.end();}
