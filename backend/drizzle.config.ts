import "dotenv/config";
import { defineConfig } from "drizzle-kit";
import { secureDatabaseUrl } from "./src/config/database-url.js";

const url = process.env.DATABASE_MIGRATION_URL;
if (!url || url.includes("REPLACE_"))
  throw new Error("Set DATABASE_MIGRATION_URL before running migration tooling.");
export default defineConfig({
  schema: "./src/db/schema/index.ts",
  out: "./drizzle",
  dialect: "postgresql",
  dbCredentials: { url: secureDatabaseUrl(url) },
  strict: true,
  verbose: false,
});
