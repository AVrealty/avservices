import "dotenv/config";
import { createInterface } from "node:readline/promises";
import { Writable } from "node:stream";
import { z } from "zod";
import { parseEnv } from "../config/env.js";
import { connectDatabase } from "../db/index.js";
import { createAuthRepository } from "../modules/auth/auth.repository.js";
import { AuthService } from "../modules/auth/auth.service.js";
import { createPasswordService } from "../modules/auth/password.service.js";
import { createEmailService } from "../services/email/email.service.js";
import { fullName, email, password } from "../modules/auth/auth.validation.js";
import { logError } from "../utils/logger.js";

// Operator-only interactive command. No secrets in CLI arguments or seed files.
async function main() {
  if (!process.stdin.isTTY) throw new Error("Run account provisioning in an interactive terminal");
  const config = parseEnv(process.env);
  const bootstrap = process.argv.includes("--bootstrap");
  let hidden = false;
  const output = new Writable({
    write(chunk, _encoding, callback) {
      if (!hidden) process.stdout.write(chunk);
      callback();
    },
  });
  const prompt = createInterface({ input: process.stdin, output, terminal: true });
  try {
    const role = bootstrap
      ? "admin"
      : z.enum(["staff", "admin"]).parse(await prompt.question("Role (staff/admin): "));
    const createdBy = bootstrap
      ? undefined
      : z.uuid().parse(await prompt.question("Creating active admin user ID: "));
    const name = fullName.parse(await prompt.question("Full name: "));
    const address = email.parse(await prompt.question("Email: "));
    process.stdout.write("Password (hidden, 12–128 characters): ");
    hidden = true;
    const secret = password.parse(await prompt.question(""));
    hidden = false;
    process.stdout.write("\n");
    const { db, pool } = connectDatabase(config.DATABASE_URL);
    try {
      const auth = new AuthService(
        createAuthRepository(db),
        await createPasswordService(),
        createEmailService(config),
        config.CSRF_SECRET,
      );
      const user = await auth.provision(
        { fullName: name, email: address, role, createdBy, bootstrap },
        secret,
      );
      console.info(
        user
          ? role === "staff"
            ? "Staff account created. Credentials email attempted; password change is required on login. Use admin resend if delivery was not confirmed."
            : "Account created. Email verification is required; resend is available if delivery failed."
          : "Account already exists; nothing was overwritten.",
      );
    } finally {
      await pool.end();
    }
  } finally {
    hidden = false;
    prompt.close();
    output.end();
  }
}
main().catch((error) => {
  logError(
    "Account creation failed. Check inputs, configuration, creator permission, and database schema.",
    error,
  );
  process.exitCode = 1;
});
