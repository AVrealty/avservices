import { drizzle } from "drizzle-orm/node-postgres";
import { getTableColumns, type Table } from "drizzle-orm";
import type { Pool } from "pg";
import * as schema from "../src/db/schema/index.js";

// Capture actual Drizzle SQL against a scripted driver; never connects to PostgreSQL.
export function queryDatabase(steps: { match: RegExp; rows?: unknown[][]; error?: Error }[] = []) {
  const queries: { text: string; params: unknown[] }[] = [];
  const pending = [...steps];
  const client = {
    async query(config: string | { text: string }, params: unknown[] = []) {
      const text = typeof config === "string" ? config : config.text;
      queries.push({ text, params });
      if (/^(begin|commit|rollback)$/i.test(text)) return { rows: [] };
      const step = pending.shift();
      if (!step || !step.match.test(text)) throw new Error(`Unexpected test query: ${text}`);
      if (step.error) throw step.error;
      return { rows: step.rows ?? [] };
    },
  };
  return { db: drizzle(client as unknown as Pool, { schema }), queries, pending };
}
export function tableRow(table: Table, record: object): unknown[] {
  return Object.keys(getTableColumns(table)).map((key) => {
    const value = (record as Record<string, unknown>)[key];
    return value instanceof Date
      ? value.toISOString()
      : typeof value === "bigint"
        ? String(value)
        : value;
  });
}
