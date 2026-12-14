import { readFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { createInterface } from "node:readline/promises";
import { Writable } from "node:stream";
import { getDb } from "../lib/db.js";
import { checkPassword,hashPassword,normalizePhone,validEmail,validPassword,validPhone } from "../lib/auth.js";

const db = getDb();
const output = new Writable({
  write(chunk, _encoding, callback){
    if(!output.muted)process.stdout.write(chunk);
    callback();
  }
});
const prompt=createInterface({input:process.stdin,output,terminal:process.stdin.isTTY});
try {
  const email=(await prompt.question("Admin email (use your existing email if already registered): ")).trim().toLowerCase();
  if(!validEmail(email))throw new Error("Enter a valid email address.");
  const phone=normalizePhone(await prompt.question("Admin mobile number: "));
  if(!validPhone(phone))throw new Error("Enter a valid 10-digit Indian mobile number.");
  process.stdout.write("Admin password (use your existing password if already registered): ");
  output.muted=true;
  const password=await prompt.question("");
  output.muted=false;
  process.stdout.write("\n");
  if(!validPassword(password))throw new Error("Enter a password between 10 and 128 characters.");
  const sql=await readFile(new URL("../db/schema.sql",import.meta.url),"utf8");
  await db.query(sql);
  const {rows:[account]}=await db.query("SELECT id,role,status,phone,password_hash FROM accounts WHERE email=$1",[email]);
  if(account){
    if(account.role!=="admin" || account.status!=="active" || !await checkPassword(password,account.password_hash)){
      throw new Error("Enter the email and password of an active Admin account.");
    }
    const updated=await db.query("UPDATE accounts SET phone=$1 WHERE id=$2 AND role='admin' AND status='active' AND phone IN ('',$1)",[phone,account.id]);
    if(!updated.rowCount)throw new Error("This Admin already has a different mobile number.");
  }else{
    await db.query("INSERT INTO accounts (id,role,status,name,email,phone,password_hash) VALUES ($1,'admin','active',$2,$3,$4,$5)",
      [randomUUID(),"MoveRoute Admin",email,phone,await hashPassword(password)]);
  }
  console.log("Database ready. Sign in at /main with your mobile number and password.");
}catch(error){
  const duplicate=error.code==="23505";
  if(duplicate && error.constraint==="accounts_role_mobile")console.error("Setup failed: a mobile number is already used twice in the same account role. Use a different Admin mobile or resolve existing duplicates before deploying.");
  else console.error(error.code ? "Setup failed: database error "+error.code : error.message);
  process.exitCode=1;
}finally{
  prompt.close();
  await db.end();
}
