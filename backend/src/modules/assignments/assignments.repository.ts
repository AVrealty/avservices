import type { Database } from "../../db/index.js";
import type { AssignmentsRepository } from "./assignments.types.js";
import { createAssignmentReads } from "./assignments.read.repository.js";
import { createAssignmentMutations } from "./assignments.mutation.repository.js";

export function createAssignmentsRepository(
  db: Database,
  cloudName?: string,
): AssignmentsRepository {
  return { ...createAssignmentReads(db, cloudName), ...createAssignmentMutations(db) };
}
