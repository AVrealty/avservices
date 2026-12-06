import "dotenv/config";
import { parseEnv } from "../config/env.js";
import { connectDatabase } from "../db/index.js";
import { createRequestsRepository } from "../modules/requests/requests.repository.js";
import { RequestsService } from "../modules/requests/requests.service.js";
import { createRequestMediaProvider } from "../services/media/request-media.provider.js";
import { logError } from "../utils/logger.js";

try {
  const config = parseEnv(process.env),
    { db, pool } = connectDatabase(config.DATABASE_URL);
  try {
    const service = new RequestsService(
      createRequestsRepository(db),
      createRequestMediaProvider(config),
      config.REQUEST_NOTIFY_EMAILS,
    );
    console.info(`Processed ${await service.cleanup()} request-upload cleanup records.`);
  } finally {
    await pool.end();
  }
} catch (error) {
  logError("Request upload cleanup failed", error);
  process.exitCode = 1;
}
