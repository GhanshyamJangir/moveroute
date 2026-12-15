import {readFileSync} from 'node:fs';
import {getDb} from '../lib/db.js';
const db=getDb();
await db.query(readFileSync(new URL('../db/captain-live-check.sql',import.meta.url),'utf8'));
console.log('Captain live photo 24-hour migration applied.');
await db.end?.();
