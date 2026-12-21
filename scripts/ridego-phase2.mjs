import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
const sql=readFileSync(new URL('../db/ridego-phase2.sql',import.meta.url),'utf8');
const checksum=createHash('sha256').update(sql.replaceAll('\r\n','\n')).digest('hex');
export async function migrate(c,apply=false){
 await c.query('BEGIN');
 try{
 await c.query("SET LOCAL lock_timeout='5s'");
 await c.query('SELECT pg_advisory_xact_lock(74300820)');
 if((await c.query("SELECT to_regnamespace('ridego') IS NOT NULL AS present")).rows[0].present){
 const row=(await c.query('SELECT checksum FROM ridego.version_log WHERE version=2')).rows[0];
 if(row?.checksum!==checksum)throw Error('Schema or checksum mismatch');
 await c.query('ROLLBACK');return 'unchanged';
 }
 await c.query(sql);
 await c.query('INSERT INTO ridego.version_log(version,checksum) VALUES(2,$1)',[checksum]);
 await c.query(apply?'COMMIT':'ROLLBACK');return apply?'applied':'rolled back';
 }catch(e){await c.query('ROLLBACK');throw e}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const url=process.env.RIDEGO_STAGING_URL;
 if(!url||url===process.env.DATABASE_URL)throw Error('Provide a separate RIDEGO_STAGING_URL');
 const {Client}=await import('pg');
 const c=new Client({connectionString:url,connectionTimeoutMillis:10000});
 try{
 await c.connect();
 const name=(await c.query('SELECT current_database() AS name')).rows[0].name;
 if(!/(_staging|_test)$/.test(name))throw Error('Expected staging database');
 console.log(await migrate(c,process.argv[2]==='--apply'&&process.argv[3]===name));
 }catch(e){console.error('Staging migration failed',e.code||e.name);process.exitCode=1}
 finally{await c.end()}
}
