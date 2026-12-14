import {readFile} from 'node:fs/promises';
import {getDb} from '../lib/db.js';
const db=getDb();
try {
  await db.query(await readFile(new URL('../db/parcel-system.sql',import.meta.url),'utf8'));
  console.log('Parcel tables created or verified. Existing bookings unchanged.');
} catch(error) {
  console.error('Parcel migration failed:',error.message);
  process.exitCode=1;
} finally { await db.end(); }
