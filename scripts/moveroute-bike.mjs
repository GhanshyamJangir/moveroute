import {readFileSync} from 'node:fs';
import {Client} from 'pg';
import {migrate} from './ridego-phase2.mjs';
const url=process.env.MR_MIGRATION_URL;
if(!url)throw Error('Set MR_MIGRATION_URL for a restored database copy');
const db=new Client({connectionString:url,connectionTimeoutMillis:10000});
try{
 await db.connect();
 const name=(await db.query('SELECT current_database() AS name')).rows[0].name;
 const commit=process.argv[2]==='--apply'&&process.argv[3]===name;
 if(!/(_staging|_test)$/.test(name)||process.env.DATABASE_URL===url)throw Error('Staging or test clone required');
 console.log('Phase 2',await migrate(db,commit));
 await db.query('BEGIN');
 await db.query("SET LOCAL lock_timeout='5s'");
 await db.query(readFileSync(new URL('../db/moveroute-bike.sql',import.meta.url),'utf8'));
 await db.query(commit?'COMMIT':'ROLLBACK');
 console.log(commit?'Bike schema applied':'Bike schema rolled back');
}catch(e){await db.query('ROLLBACK').catch(()=>{});console.error(e.code||'Check test database name and credentials');process.exitCode=1}
finally{await db.end()}
