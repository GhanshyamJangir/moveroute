import assert from 'node:assert/strict';
import test from 'node:test';
import pg from 'pg';
import {GET,POST} from '../app/api/ride-peer-chat/route.js';

test('Passenger and Captain can contact each other only between acceptance and ride start',async t=>{
  const previous=process.env.DATABASE_URL;
  process.env.DATABASE_URL='postgres://localhost/moveroute_test';
  t.after(()=>{
    if(previous===undefined)delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL=previous;
  });
  const ride={
    id:'RD-EXAMPLE',status:'accepted',customer_id:'customer-id',captain_id:'captain-id',
    customer_name:'Passenger',customer_phone:'9000000001',
    captain_name:'Captain',captain_phone:'9000000002'
  };
  let user={id:'customer-id',role:'customer',status:'active'};
  let race=false,writes=0,reads=0;
  t.mock.method(pg.Pool.prototype,'query',async(sql,args)=>{
    if(sql.startsWith('SELECT a.id'))return {rows:[user]};
    if(sql.includes('FROM rides r JOIN accounts'))return {rows:[ride]};
    if(sql.includes('FROM ride_peer_messages')){reads++;return {rows:[]};}
    if(sql.startsWith('INSERT INTO request_limits'))return {rows:[{hits:2}]};
    if(sql.startsWith('INSERT INTO ride_peer_messages')){
      assert.match(sql,/r\.status=ANY/);
      assert.match(sql,/FOR SHARE OF r/);
      assert.deepEqual(args.slice(4),[['accepted','arrived'],'customer-id','captain-id']);
      if(race)return {rowCount:0};
      writes++;
      return {rowCount:1};
    }
    throw Error('Unexpected query');
  });
  const url='https://moveroute.test/api/ride-peer-chat';
  const headers={Cookie:'moveroute_session='+'a'.repeat(64)};
  const read=()=>GET(new Request(url+'?rideId='+ride.id,{headers}));
  const send=()=>POST(new Request(url,{
    method:'POST',headers:{...headers,Origin:'https://moveroute.test','Content-Type':'application/json'},
    body:JSON.stringify({rideId:ride.id,message:'At pickup'})
  }));
  for(const role of ['customer','picker']){
    user=role==='customer'?{id:'customer-id',role,status:'active'}:{id:'captain-id',role,status:'active'};
    for(const stage of ['accepted','arrived']){
      ride.status=stage;
      const contact=await (await read()).json();
      assert.equal(contact.canCall,true);
      assert.equal(contact.canChat,true);
      assert.equal(contact.peerPhone,role==='customer'?ride.captain_phone:ride.customer_phone);
      assert.equal((await send()).status,200);
    }
    for(const stage of ['offered','in_progress','completed','cancelled']){
      ride.status=stage;
      const contact=await (await read()).json();
      assert.equal(contact.canCall,false);
      assert.equal(contact.canChat,false);
      assert.equal(contact.peerPhone,null);
      assert.deepEqual(contact.messages,[]);
      assert.equal((await send()).status,403);
    }
  }
  ride.status='accepted';
  race=true;
  assert.equal((await send()).status,403);
  assert.equal(writes,4);
  assert.equal(reads,4);
});
