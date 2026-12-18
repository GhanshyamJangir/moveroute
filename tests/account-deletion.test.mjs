import test from 'node:test';
import assert from 'node:assert/strict';
import {accountDeletion} from '../lib/account-deletion.js';

test('Customer and Captain can request deletion without targeting another account',async()=>{
  const items=new Map();
  const request=new Request('https://moveroute.test/api/account-deletion',{method:'POST'});
  const db={query:async(sql,args)=>{
    if(sql.startsWith('INSERT INTO request_limits'))return {rows:[{hits:2}]};
    if(sql.includes('INSERT INTO account_deletion_requests')&&!items.has(args[0]))
      items.set(args[0],{requested_at:'2026-12-18T06:00:00.000Z'});
    return {rows:items.has(args[0])?[items.get(args[0])]:[]};
  }};
  assert.equal((await accountDeletion(db,null,request,{confirm:true})).status,401);
  assert.equal((await accountDeletion(db,{id:'admin',role:'admin'},request,{confirm:true})).status,401);
  const captain={id:'captain',role:'picker',status:'pending'};
  assert.equal((await accountDeletion(db,captain,request,{})).status,422);
  for(let attempt=0;attempt<2;attempt++){
    const submitted=await accountDeletion(db,captain,request,{confirm:true,accountId:'someone-else'});
    assert.equal(submitted.status,202);
    assert.equal((await submitted.json()).requestedAt,'2026-12-18T06:00:00.000Z');
  }
  assert.deepEqual([...items.keys()],['captain']);
  const customer={id:'customer',role:'customer'};
  assert.equal((await (await accountDeletion(db,customer,request)).json()).requestedAt,null);
  assert.equal((await accountDeletion(db,customer,request,{confirm:true})).status,202);
});
