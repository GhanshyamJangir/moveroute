import {readFile} from "node:fs/promises";
import {getDb} from "../lib/db.js";
const db=getDb();
try{
  await db.query(await readFile(new URL("../db/picker-documents.sql",import.meta.url),"utf8"));
  console.log("Picker document fields are ready. Existing data is unchanged.");
}catch(error){
  console.error("Picker migration failed:",error.message);
  process.exitCode=1;
}finally{await db.end();}
