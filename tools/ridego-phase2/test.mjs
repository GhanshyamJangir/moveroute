import {PGlite} from '@electric-sql/pglite';
import {initializeDatabase} from '../../scripts/database-bootstrap.mjs';
import {migrate} from "../../scripts/ridego-phase2.mjs";
import {cashReport} from '../../lib/bike-finance.js';

import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const db=new PGlite();
const exec=sql=>db.exec(sql);
const rows=async sql=>(await db.query(sql)).rows;
const client={query:async (sql,args)=>args?db.query(sql,args):(await exec(sql)).at(-1),release(){}};
try {
 await initializeDatabase({connect:async()=>client});
 console.log("Existing bootstrap OK");
 const id=n=>"'00000000-0000-4000-8000-00000000000"+n+"'";
 const a=id(1),p=id(2),u=id(3);
 await exec(['admin','picker','customer'].map((role,i)=>`INSERT INTO accounts(id,role,status,name,email,phone,password_hash) VALUES(${id(i+1)},'${role}','active','Test','${role}@example.org','999999999${i}','fixture');`).join(''));
 await exec(`INSERT INTO rides(id,customer_id,captain_id,vehicle_type,pickup_address,drop_address,pickup_lat,pickup_lng,distance_km,fare,commission,status,payment_method,payment_status,pickup_code_encrypted)
 VALUES('old',${u},${p},'bike','Start','End point',26,75,4,100,15,'completed','cash','collected','legacy');
 INSERT INTO captain_ledger(captain_id,reference,kind,amount_paise) VALUES(${p},'old','ride_commission',-1500)`);
 const snapshot=()=>rows('select * from accounts order by id').then(async accounts=>[accounts,await rows('select * from rides'),await rows('select * from ride_settings'),await rows('select * from captain_ledger')]);

 const upgrade=readFileSync(new URL('../../db/moveroute-bike.sql',import.meta.url),'utf8');
 await exec(upgrade);await exec(upgrade);
 const before=await snapshot();
 assert.equal(await migrate(client),'rolled back');
 assert.equal((await rows("select to_regnamespace('ridego') as ns"))[0].ns,null);
 assert.equal(await migrate(client,true),'applied');
 assert.equal(await migrate(client,true),'unchanged');
 assert.deepEqual(await snapshot(),before);
 console.log('Rollback, repeat and preservation OK');
 await exec(upgrade);await exec(upgrade);
 const reject=(q,code)=>assert.rejects(exec(q),e=>e.code===code);
 const receipt=(ref,amount,actor=a)=>`insert into ridego.cash_receipts(receipt,captain_id,admin_id,amount_paise) values('${ref}',${p},${actor},${amount})`;
 const due=async()=>Number((await rows('select due_paise from ridego.balances'))[0].due_paise);
 assert.equal(Number((await rows('select total_paise from ridego.cash_rides'))[0].total_paise),10000);
 assert.equal(await due(),1500);
 await reject(receipt('BAD1',600,u),'P0001');
 const admin={role:'admin',id:a.slice(1,-1),status:'active'};
 const captain={role:'picker',id:p.slice(1,-1),status:'active'};
 const report=async user=>(await cashReport(db,user,{date:new Date().toISOString().slice(0,10),period:'month'})).json();
 assert.equal((await cashReport(db,admin,{action:'receive',captain:captain.id,receipt:'MR-TEST-01',amount:600,remark:'test'})).status,200);
 assert.equal(Number((await report(captain)).balances[0].due_paise),900);
 assert.equal((await report(admin)).history.length,1);
 await exec(`INSERT INTO rides(id,customer_id,captain_id,vehicle_type,pickup_address,drop_address,pickup_lat,pickup_lng,distance_km,fare,commission,status,payment_method,payment_status,paid_at,pickup_code_encrypted)
 VALUES('auto-test',${u},${p},'auto','Start','End point',26,75,4,150,22.5,'completed','cash','collected',now(),'legacy')`);
 assert.equal((await rows("SELECT vehicle_type FROM ridego.cash_rides WHERE ride_id='auto-test'"))[0].vehicle_type,'auto');
 assert.equal((await report(captain)).rides[0].vehicle_type,'auto');
 console.log('Cash API scopes, auto report and receipt OK');
 await reject(receipt('MR-TEST-01',600),'23505');
 await reject(receipt('PAY2',901),'P0001');
 assert.equal(await due(),900);
 await exec(receipt('PAY2',900));
 assert.equal(await due(),0);
 assert.equal((await rows('select * from ridego.audit')).length,2);
 await reject('delete from ridego.cash_receipts','P0001');
 console.log('Cash, partial, duplicate, overpayment, role, audit and full settlement OK');
 await exec(`insert into ridego.bikes values(${id(4)},${p},'RJ14AA1234','Test',true)`);
 const doc=(who,days)=>`insert into ridego.documents(id,captain_id,bike_id,kind,object_key,state,reviewer,reviewed_at,expires_on) values(${id(5)},${p},${id(4)},'insurance','private/key','approved',${who},now(),current_date + (${days}))`;
 await reject(doc(u,1),'P0001');await reject(doc(a,-1),'P0001');await exec(doc(a,20));
 const otp=`insert into ridego.challenges(id,purpose,ride_id,digest,expires_at) values(gen_random_uuid(),'ride','old',decode(repeat('01',32),'hex'),now()+interval '10 minutes')`;
 await exec(otp);await reject(otp,'23505');
 await reject('update ridego.challenges set attempts=6','23514');
 await reject('update ridego.challenges set expires_at=issued_at','23514');
 await exec("update ridego.challenges set revoked_at=now()");await exec(otp);
 await exec("insert into ridego.challenges(id,purpose,panel,phone,digest,expires_at) values(gen_random_uuid(),'login','customer','9999999999',decode(repeat('02',32),'hex'),now()+interval '5 minutes')");
 await exec(`insert into ridego.fares(effective_at,admin_id,base_paise,per_km_paise,min_paise,included_m,free_wait_sec,wait_per_min_paise,cancellation_bps,cancellation_cap_paise,commission_bps) values(now(),${a},100,100,100,3000,180,150,1000,10000,1500); insert into ridego.quotes values('old',1,4000,10000)`);
 await reject('update ridego.fares set base_paise=3','P0001');
 console.log('KYC, bike, OTP constraints, quote and fare history OK');
} catch(e){console.error(e.message,e.code,e.detail,e.position,e.stack?.split('\n').slice(-4));process.exitCode=1}
finally{await db.close()}
