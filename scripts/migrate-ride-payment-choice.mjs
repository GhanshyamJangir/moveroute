import {readFileSync} from 'node:fs';
import pg from 'pg';
if(!process.env.DATABASE_URL)throw Error('DATABASE_URL is required');
const client=new pg.Client({connectionString:process.env.DATABASE_URL});
try {await client.connect();await client.query(readFileSync(new URL('../db/ride-payment-choice.sql',import.meta.url),'utf8'));console.log('Ride payment choice migration successful.');}finally {await client.end();}
