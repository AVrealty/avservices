import pg from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import * as schema from "./schema/index.js";
import { logError } from "../utils/logger.js";
import { secureDatabaseUrl } from "../config/database-url.js";

export { secureDatabaseUrl } from "../config/database-url.js";
export function connectDatabase(url: string) {
  // No startup migrations or DDL, and never log the connection string.
  const pool = new pg.Pool({
    connectionString: secureDatabaseUrl(url),
    max: 10,
    connectionTimeoutMillis: 5000,
    idleTimeoutMillis: 30_000,
    statement_timeout: 10_000,
    query_timeout: 12_000,
  });
  pool.on("error", (error) => logError("Database pool connection failed", error));
  return { db: drizzle(pool, { schema }), pool };
}
export type Database = ReturnType<typeof connectDatabase>["db"];
