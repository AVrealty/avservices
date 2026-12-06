import "dotenv/config";
import { lt, or, isNotNull } from "drizzle-orm";
import { parseEnv } from "../config/env.js";
import { connectDatabase } from "../db/index.js";
import { authSessions } from "../db/schema/index.js";
import { logError } from "../utils/logger.js";

// Explicit operator maintenance, never run by startup/install/tests. No DDL.
async function main() {
  const config = parseEnv(process.env),
    { db, pool } = connectDatabase(config.DATABASE_URL);
  try {
    const deleted = await db
      .delete(authSessions)
      .where(or(lt(authSessions.expiresAt, new Date()), isNotNull(authSessions.revokedAt)))
      .returning({ id: authSessions.id });
    console.info(`Removed ${deleted.length} expired/revoked sessions.`);
  } finally {
    await pool.end();
  }
}
main().catch((error) => {
  logError("Session cleanup failed; check configuration and database availability.", error);
  process.exitCode = 1;
});
