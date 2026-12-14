import { readFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { createInterface } from "node:readline/promises";
import { Writable } from "node:stream";
import { getDb } from "../lib/db.js";
import { hashPassword,validEmail,validPassword } from "../lib/auth.js";

const db = getDb();
const output = new Writable({
  write(chunk, _encoding, callback){
    if(!output.muted)process.stdout.write(chunk);
    callback();
  }
});
const prompt=createInterface({input:process.stdin,output,terminal:process.stdin.isTTY});
try {
  const email=(await prompt.question("Admin email: ")).trim().toLowerCase();
  process.stdout.write("Admin password (minimum 10 characters): ");
  output.muted=true;
  const password=await prompt.question("");
  output.muted=false;
  process.stdout.write("\n");
  if(!validEmail(email)||!validPassword(password))throw new Error("Enter a valid email and a password between 10 and 128 characters.");
  const sql=await readFile(new URL("../db/schema.sql",import.meta.url),"utf8");
  await db.query(sql);
  const result=await db.query("INSERT INTO accounts (id,role,status,name,email,phone,password_hash) VALUES ($1,'admin','active',$2,$3,'',$4) ON CONFLICT (email) DO NOTHING",
    [randomUUID(),"MoveRoute Admin",email,await hashPassword(password)]);
  if(!result.rowCount)throw new Error("An account already uses that email. The existing account was kept.");
  console.log("Database ready. Sign in to MoveRoute at /main.");
}catch(error){
  console.error(error.code ? "Setup failed: database error "+error.code : error.message);
  process.exitCode=1;
}finally{
  prompt.close();
  await db.end();
}
