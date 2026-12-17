import test from 'node:test';
import assert from 'node:assert/strict';
import {handleRideRequest} from '../lib/ride-api.js';

test('A cancelled ride can have a private help request visible to its sender and admin',async()=>{
  const id='RD-0123456789ABCDEF';
  const ride={id,status:'cancelled',customer_id:'customer',captain_id:'captain'};
  let user={id:'customer',role:'customer',status:'active'};
  const messages=[];
  async function query(sql,params){
    if(sql.startsWith('SELECT a.id'))return {rows:[user]};
    if(sql.startsWith('INSERT INTO request_limits'))return {rows:[{hits:1}]};
    if(sql.startsWith('SELECT * FROM rides')||sql.startsWith('SELECT id,customer_id,captain_id FROM rides'))return {rows:[ride]};
    if(sql.startsWith('INSERT INTO ride_support')){
      const [id,rideId,senderId,message,category]=params;
      assert.equal(rideId,ride.id);
      messages.push({id,senderId,message,category});
    }
    if(sql.includes('FROM ride_support m')){
      assert.match(sql,/m.category IS NULL OR m.sender_id=\$2 OR \$3::boolean/);
      return {rows:messages.filter(message=>!message.category||message.senderId===params[1]||params[2])};
    }
    return {rows:[]};
  }
  const db={query,connect:async()=>({query,release(){}})};
  const call=(route,body)=>handleRideRequest(new Request('https://moveroute.test/api/'+route,{
    method:'POST',headers:{Origin:'https://moveroute.test','Content-Type':'application/json',Cookie:'moveroute_session='+'a'.repeat(64)},
    body:JSON.stringify({id,...body})
  }),route,db);
  assert.equal((await call('ride-action',{action:'message',category:'Invalid',message:'Please help'})).status,422);
  const result=await (await call('ride-action',{action:'message',category:'Wrong pickup',message:'Please help'})).json();
  assert.equal(result.helpCategory,'Wrong pickup');
  assert.equal(result.ticketId,messages[0].id);
  assert.equal((await (await call('ride-details',{})).json()).messages.length,1);
  user={id:'captain',role:'picker',status:'active'};
  assert.equal((await (await call('ride-details',{})).json()).messages.length,0);
  user={id:'admin',role:'admin',status:'active'};
  assert.equal((await (await call('ride-details',{})).json()).messages[0].category,'Wrong pickup');
});
