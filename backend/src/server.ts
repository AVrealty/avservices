import "dotenv/config";
import { ConfigurationError, parseEnv } from "./config/env.js";
import { connectDatabase } from "./db/index.js";
import { createApp } from "./app.js";
import { createAuthRepository } from "./modules/auth/auth.repository.js";
import { AuthService } from "./modules/auth/auth.service.js";
import { createPasswordService } from "./modules/auth/password.service.js";
import { createEmailService } from "./services/email/email.service.js";
import { createRequestSms } from "./services/notifications/request-sms.js";
import { createGoogleProvider } from "./services/oauth/google.provider.js";
import { logError } from "./utils/logger.js";
import { StaffService } from "./modules/admin/staff.service.js";
import { createStaffRepository } from "./modules/admin/staff.repository.js";
import { createImageService } from "./services/media/cloudinary.service.js";
import { createProfileRepository } from "./modules/users/profile.repository.js";
import { ProfileService } from "./modules/users/profile.service.js";
import { AccountSecurityService } from "./modules/users/account-security.service.js";
import { createAccountSecurityRepository } from "./modules/users/account-security.repository.js";
import { AccountsService } from "./modules/admin/accounts.service.js";
import { createAccountsRepository } from "./modules/admin/accounts.repository.js";
import { createRequestsRepository } from "./modules/requests/requests.repository.js";
import { RequestsService } from "./modules/requests/requests.service.js";
import { createRequestMediaProvider } from "./services/media/request-media.provider.js";
import { AssignmentsService } from "./modules/assignments/assignments.service.js";
import { createAssignmentsRepository } from "./modules/assignments/assignments.repository.js";
import { WorkService } from "./modules/work/work.service.js";
import { createWorkRepository } from "./modules/work/work.repository.js";
import { createRequestUploadsRepository } from "./modules/requests/request-uploads.repository.js";
import { createNotificationsRepository } from "./modules/notifications/notifications.repository.js";
import { createCustomerRepository } from "./modules/customer/customer.repository.js";
import { CustomerService } from "./modules/customer/customer.service.js";
import { PaymentsService } from "./modules/payments/payments.service.js";
import { createStripeProvider } from "./services/payments/stripe.provider.js";
import { createNotificationDelivery } from "./services/notifications/notification-delivery.js";

try {
  const config = parseEnv(process.env),
    { db, pool } = connectDatabase(config.DATABASE_URL);
  const passwords = await createPasswordService();
  const mail = createEmailService(config);
  const notificationDelivery = createNotificationDelivery(db, mail, createRequestSms(db, config));
  const images = createImageService(config);
  const profiles = new ProfileService(createProfileRepository(db), images);
  const requests = new RequestsService(
    createRequestsRepository(db, config.CLOUDINARY_CLOUD_NAME),
    createRequestMediaProvider(config),
    config.REQUEST_NOTIFY_EMAILS,
  );
  const auth = new AuthService(
    createAuthRepository(db, config.CLOUDINARY_CLOUD_NAME),
    passwords,
    mail,
    config.CSRF_SECRET,
  );
  const server = createApp(
    config,
    auth,
    createGoogleProvider(config),
    new StaffService(createStaffRepository(db), passwords, mail),
    {
      sendNotifications: notificationDelivery.send,
      profiles,
      accountSecurity: new AccountSecurityService(
        createAccountSecurityRepository(db),
        passwords,
        mail,
        config.CSRF_SECRET,
      ),
      payments: new PaymentsService(db, createStripeProvider(config)),
      requests,
      customer: new CustomerService(
        createCustomerRepository(db, config.CLOUDINARY_CLOUD_NAME),
        createWorkRepository(db),
      ),
      work: new WorkService(
        createWorkRepository(db),
        requests,
        createRequestUploadsRepository(db, "report"),
        createRequestMediaProvider(config),
      ),
      notifications: createNotificationsRepository(db),
      assignments: new AssignmentsService(
        createAssignmentsRepository(db, config.CLOUDINARY_CLOUD_NAME),
        requests,
      ),
      accounts: new AccountsService(createAccountsRepository(db), images, (assets) =>
        profiles.cleanupAssets(assets),
      ),
    },
  ).listen(config.PORT, config.NODE_ENV === "production" ? "0.0.0.0" : "127.0.0.1", () => {
    console.info(`AV Services API listening on port ${config.PORT}.`);
    notificationDelivery.start();
  });
  const shutdown = () => {
    const notificationsStopped = notificationDelivery.stop();
    server.close(() => {
      void notificationsStopped.then(() => pool.end());
    });
    setTimeout(() => process.exit(1), 10_000).unref();
  };
  process.once("SIGINT", shutdown);
  process.once("SIGTERM", shutdown);
} catch (error) {
  logError(
    error instanceof ConfigurationError
      ? `API startup failed: ${error.message}`
      : "API startup failed",
    error,
  );
  process.exitCode = 1;
}
