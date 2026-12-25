
import { drizzle } from "drizzle-orm/node-postgres";
import { ResilientPool } from "./resilientPool";
import * as schema from "@shared/schema";

if (!process.env.DATABASE_URL) {
  throw new Error(
    "DATABASE_URL must be set. Did you forget to provision a database?",
  );
}

export const pool = new ResilientPool({
  connectionString: process.env.DATABASE_URL,
  max: 10,
  idleTimeoutMillis: 30000,
  // A database that has been idle can take more than a few seconds to wake.
  connectionTimeoutMillis: 15000,
  keepAlive: true,
});
export const db = drizzle(pool, { schema });
