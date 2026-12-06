import "dotenv/config";
import { parseEnv } from "../config/env.js";
import { connectDatabase } from "../db/index.js";
import { createImageService } from "../services/media/cloudinary.service.js";
import { createProfileRepository } from "../modules/users/profile.repository.js";
import { ProfileService } from "../modules/users/profile.service.js";
import { logError } from "../utils/logger.js";

async function main() {
  const config = parseEnv(process.env),
    images = createImageService(config);
  if (!images.configured) throw new Error("Configure Cloudinary before retrying image cleanup");
  const { db, pool } = connectDatabase(config.DATABASE_URL);
  try {
    const count = await new ProfileService(createProfileRepository(db), images).cleanupPending();
    console.info(
      `Processed ${count} pending image deletions. Failed deletions remain pending for retry.`,
    );
  } finally {
    await pool.end();
  }
}
main().catch((error) => {
  logError("Image cleanup failed", error);
  process.exitCode = 1;
});
