import { and, eq } from "drizzle-orm";
import type { Database } from "../../db/index.js";
import type { Principal } from "../auth/auth.types.js";
import type { RequestTransaction } from "../requests/requests.policy.js";
import {
  serviceReports as reports,
  serviceAssignments as assignments,
  serviceRequests as requests,
} from "../../db/schema/index.js";
import { requestScope, requireTechnician } from "../assignments/assignments.scope.js";
import { lockOwnAssignment, lockWorkRequest, workChanged } from "./work.policy.js";
import { AppError } from "../../middleware/errors.js";

export async function reportUploadScope(
  db: Pick<Database, "select">,
  principal: Principal,
  draftKey: string,
) {
  requireTechnician(principal);
  const [report] = await db
    .select({ id: reports.id, requestId: reports.requestId, assignmentId: reports.assignmentId })
    .from(reports)
    .innerJoin(assignments, eq(assignments.id, reports.assignmentId))
    .innerJoin(requests, eq(requests.id, reports.requestId))
    .where(
      and(
        eq(reports.id, draftKey),
        eq(reports.authorId, principal.user.id),
        eq(reports.status, "draft"),
        eq(assignments.status, "active"),
        eq(assignments.technicianId, principal.user.id),
        requestScope(principal),
      ),
    )
    .limit(1);
  if (!report) throw new AppError(404, "REPORT_NOT_FOUND", "This report draft is not available.");
  return report;
}
export async function lockReportUpload(
  tx: RequestTransaction,
  principal: Principal,
  draftKey: string,
  now: Date,
) {
  const initial = await reportUploadScope(tx, principal, draftKey);
  const request = await lockWorkRequest(tx, principal, initial.requestId, now);
  await lockOwnAssignment(tx, principal, request.id, initial.assignmentId);
  const [report] = await tx.select().from(reports).where(eq(reports.id, initial.id)).for("update");
  if (!report || report.status !== "draft" || request.status === "closed") throw workChanged();
  if (
    report.kind === "inspection"
      ? !["assigned", "inspection_scheduled", "inspection_review", "ready_for_estimate"].includes(
          request.status,
        )
      : ![
          "repair_in_progress",
          "completion_review",
          "awaiting_customer_confirmation",
          "completion_issue_reported",
        ].includes(request.status)
  )
    throw workChanged();
  return report.assignmentId;
}
