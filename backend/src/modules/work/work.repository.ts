import type { Database } from "../../db/index.js";
import { createWorkReads } from "./work.read.repository.js";
import { createWorkMutations } from "./work.mutation.repository.js";
import { createWorkMessages } from "./work.messages.repository.js";

export function createWorkRepository(db: Database) {
  return { ...createWorkReads(db), ...createWorkMutations(db), ...createWorkMessages(db) };
}
export type WorkRepository = ReturnType<typeof createWorkRepository>;
