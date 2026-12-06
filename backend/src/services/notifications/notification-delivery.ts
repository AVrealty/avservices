import type { Database } from "../../db/index.js";
import { logError } from "../../utils/logger.js";
import { processRequestNotifications } from "./outbox.service.js";
import type { RequestMailer } from "./outbox.types.js";
import { queueUpcomingVisitReminders } from "./visit-reminders.js";

export function createNotificationDelivery(db: Database, mail: RequestMailer, sms?: RequestMailer) {
  let running: Promise<void> | null = null;
  let requested = false;
  let stopped = false;
  let timer: ReturnType<typeof setInterval> | undefined;
  let remindersCheckedAt = 0;

  const send = () => {
    if (stopped) return;
    requested = true;
    if (running) return;

    // Run after the action commits and responds; providers never hold up the customer.
    running = Promise.resolve()
      .then(async () => {
        if (Date.now() - remindersCheckedAt >= 60_000) {
          remindersCheckedAt = Date.now();
          try {
            await queueUpcomingVisitReminders(db);
          } catch (error) {
            logError("Visit reminder scheduling failed", error);
          }
        }
        while (requested && !stopped) {
          requested = false;
          const result = await processRequestNotifications(db, mail, undefined, sms);
          if (result.processed === 10) requested = true;
        }
      })
      .catch((error) => logError("Automatic notification sending failed", error))
      .finally(() => {
        running = null;
        if (requested && !stopped) send();
      });
  };

  return {
    send,
    start() {
      if (timer || stopped) return;
      send();
      // Recover queued messages after restarts and existing deferred attempts.
      timer = setInterval(send, 30_000);
      timer.unref();
    },
    async stop() {
      stopped = true;
      if (timer) clearInterval(timer);
      await running;
    },
  };
}
