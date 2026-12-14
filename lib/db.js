import pg from "pg";

let pool;
export function getDb() {
  if (!pool) {
    if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is missing.");
    pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 3, idleTimeoutMillis: 2000, connectionTimeoutMillis: 12000 });
    pool.on("error",error=>console.error("MoveRoute database connection:",error.code||error.name));
  }
  return pool;
}
