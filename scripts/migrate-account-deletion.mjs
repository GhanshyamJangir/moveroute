import {readFile} from 'node:fs/promises';
import {getDb} from '../lib/db.js';

const db=getDb();
try {
  await db.query(await readFile(new URL('../db/account-deletion.sql',import.meta.url),'utf8'));
  console.log('Account deletion migration applied.');
} finally {
  await db.end();
}
