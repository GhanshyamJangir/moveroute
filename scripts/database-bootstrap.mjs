import {readFile} from 'node:fs/promises';

const freshMigrations=[
  'parcel-system','ride-system','ride-scheduling','ride-booking-experience',
  'ride-drop-verification','ride-payment-choice','ride-safety','ride-peer-chat',
  'app-experience','native-devices','account-security','captain-operations',
  'captain-upi','captain-live-check','ride-settlement','ride-prepayment','account-deletion','captain-payouts','drop-and-bank-verification','parcel-and-ride-polish','captain-dues-policy','retired-dues-checkout','ride-live-trip','ride-night-fare','ride-broadcast-dispatch'
];

async function apply(db,name){
  return db.query(await readFile(new URL('../db/'+name+'.sql',import.meta.url),'utf8'));
}

export async function initializeDatabase(db){
  const client=await db.connect();
  try{
    await client.query('SELECT pg_advisory_lock(74300820)');
    const {rows:[schema]}=await client.query(`SELECT to_regclass('rides') AS rides,to_regclass('parcels') AS parcels,to_regclass('moveroute_bootstrap') AS bootstrap`);
    if(!schema.rides&&!schema.parcels&&!schema.bootstrap){
      await client.query('CREATE TABLE moveroute_bootstrap (migration text PRIMARY KEY)');
    }
    await apply(client,'schema');
    if(schema.bootstrap||(!schema.rides&&!schema.parcels)){
      const {rows}=await client.query('SELECT migration FROM moveroute_bootstrap');
      const applied=new Set(rows.map(row=>row.migration));
      for(const name of freshMigrations){
        if(applied.has(name))continue;
        await apply(client,name);
        await client.query('INSERT INTO moveroute_bootstrap(migration) VALUES($1)',[name]);
      }
    }else{
      // Existing live deployments keep their settings and previously applied schema migrations.
      await apply(client,'account-deletion');
      await apply(client,'captain-payouts');
      await apply(client,'drop-and-bank-verification');
      await apply(client,'parcel-and-ride-polish');
      await apply(client,'captain-dues-policy');
      await apply(client,'retired-dues-checkout');
      await apply(client,'ride-live-trip');
      await apply(client,'ride-night-fare');
      await apply(client,'ride-broadcast-dispatch');
    }
  }finally{
    // A failed SQL file can leave an explicit transaction pending on this client.
    await client.query('ROLLBACK').catch(()=>{});
    await client.query('SELECT pg_advisory_unlock(74300820)').catch(()=>{});
    client.release();
  }
}
