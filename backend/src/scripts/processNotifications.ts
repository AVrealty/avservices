import "dotenv/config";
import { parseEnv } from "../config/env.js";
import { connectDatabase } from "../db/index.js";
import { createEmailService } from "../services/email/email.service.js";
import { createRequestSms } from "../services/notifications/request-sms.js";
import { queueUpcomingVisitReminders } from "../services/notifications/visit-reminders.js";
import { processRequestNotifications } from "../services/notifications/outbox.service.js";
import { logError } from "../utils/logger.js";

try {
  const config = parseEnv(process.env),
    { db, pool } = connectDatabase(config.DATABASE_URL);
  try {
    await queueUpcomingVisitReminders(db);
    console.info(
      "Request notification batch completed",
      await processRequestNotifications(
        db,
        createEmailService(config),
        undefined,
        createRequestSms(db, config),
      ),
    );
  } finally {
    await pool.end();
  }
} catch (error) {
  logError("Request notification worker failed", error);
  process.exitCode = 1;
}
