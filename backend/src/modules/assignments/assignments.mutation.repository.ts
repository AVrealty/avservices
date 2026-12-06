import { and, asc, eq, inArray, isNull, isNotNull } from "drizzle-orm";
import type { Database } from "../../db/index.js";
import { notificationJobs } from "../../services/notifications/notification-jobs.js";
import {
  serviceAssignments as assignments,
  serviceAssignmentItems as scopes,
  serviceAppointments as appointments,
  serviceRequests as requests,
  serviceRequestItems as items,
  serviceRequestEvents as events,
  notificationOutbox,
  users,
  serviceReports,
} from "../../db/schema/index.js";
import type { AssignmentsRepository } from "./assignments.types.js";
import { AppError } from "../../middleware/errors.js";
import { requestRole } from "../requests/requests.policy.js";
import {
  activeGroup,
  assertEligible,
  bumpGroup,
  changed,
  lockStaffAndTechnicians,
  requestProgress,
} from "./assignment-mutation.helpers.js";
import { savedInspectionDate, serviceDate } from "./inspection-date.js";
import { createNotices } from "../notifications/notifications.repository.js";
import { visitReminderAt } from "../../services/notifications/workflow-emails.js";
import { retryTransaction } from "../work/work.policy.js";

export function createAssignmentMutations(db: Database): Pick<AssignmentsRepository, "mutate"> {
  return {
    async mutate(principal, action, targetId, input, hash, now) {
      requestRole(principal, "staff");
      return retryTransaction(() =>
        db.transaction(async (tx) => {
          let requestId = targetId,
            source: typeof assignments.$inferSelect | undefined,
            visit: typeof appointments.$inferSelect | undefined;
          if (["reschedule", "cancel"].includes(action)) {
            [visit] = await tx.select().from(appointments).where(eq(appointments.id, targetId));
            if (!visit)
              throw new AppError(
                404,
                "APPOINTMENT_NOT_FOUND",
                "This appointment is not available.",
              );
          }
          if (action !== "assign") {
            [source] = await tx
              .select()
              .from(assignments)
              .where(eq(assignments.id, visit?.assignmentId ?? targetId));
            if (!source)
              throw new AppError(404, "ASSIGNMENT_NOT_FOUND", "This assignment is not available.");
            requestId = source.requestId;
          }
          const techIds = [source?.technicianId, input.technicianId].filter((id): id is string =>
            Boolean(id),
          );
          const locked = await lockStaffAndTechnicians(tx, principal, techIds, now);
          const [request] = await tx
            .select()
            .from(requests)
            .where(eq(requests.id, requestId))
            .for("update");
          if (!request)
            throw new AppError(404, "REQUEST_NOT_FOUND", "This request is not available.");
          const [replay] = await tx
            .select()
            .from(events)
            .where(
              and(eq(events.requestId, requestId), eq(events.operationKey, input.operationKey)),
            );
          if (replay) {
            if (replay.payloadHash !== hash || replay.actorUserId !== principal.user.id)
              throw new AppError(
                409,
                "OPERATION_CONFLICT",
                "This action was already saved with different details. Refresh the request.",
              );
            return { requestId, replayed: true };
          }
          const beforeEstimate = [
            "under_review",
            "assigned",
            "inspection_scheduled",
            "inspection_review",
            "ready_for_estimate",
          ].includes(request.status);
          if (
            request.version !== input.expectedRequestVersion ||
            ["submitted", "closed", "ready_to_close"].includes(request.status)
          )
            throw changed();
          if (source) {
            [source] = await tx
              .select()
              .from(assignments)
              .where(eq(assignments.id, source.id))
              .for("update");
            if (!source || source.status !== "active") throw changed();
            if (visit) {
              [visit] = await tx
                .select()
                .from(appointments)
                .where(eq(appointments.id, visit.id))
                .for("update");
              if (!visit || visit.status !== "scheduled" || visit.version !== input.expectedVersion)
                throw changed();
            } else if (source.version !== input.expectedVersion) throw changed();
          }
          const allScopes = await tx
            .select()
            .from(scopes)
            .where(and(eq(scopes.requestId, requestId), isNull(scopes.releasedAt)))
            .orderBy(asc(scopes.id))
            .for("update");
          if (visit) {
            const [submittedReport] = await tx
              .select({ id: serviceReports.id })
              .from(serviceReports)
              .where(
                and(
                  eq(serviceReports.appointmentId, visit.id),
                  isNotNull(serviceReports.submittedAt),
                ),
              )
              .limit(1);
            if (submittedReport)
              throw new AppError(
                409,
                "VISIT_HAS_REPORT",
                "This visit already has a report. Schedule a new visit to preserve its history.",
              );
          }
          if (!beforeEstimate && ["assign", "reassign", "end"].includes(action)) {
            const affectedIds =
              action === "assign" || action === "reassign"
                ? input.requestItemIds!
                : allScopes
                    .filter((row) => row.assignmentId === source!.id)
                    .map((row) => row.requestItemId);
            const affected = affectedIds.length
              ? await tx
                  .select({
                    id: items.id,
                    inspectionRequired: items.inspectionRequired,
                    workStartedAt: items.workStartedAt,
                  })
                  .from(items)
                  .where(and(eq(items.requestId, requestId), inArray(items.id, affectedIds)))
                  .orderBy(asc(items.id))
                  .for("share")
              : [];
            if (
              !affected.length ||
              affected.length !== affectedIds.length ||
              affected.some((item) => item.inspectionRequired || !!item.workStartedAt)
            )
              throw new AppError(
                409,
                "SERVICE_ASSIGNMENT_LOCKED",
                "At this stage, assignment changes are limited to services quoted without an inspection and not yet started.",
              );
          }
          let assignmentId = source?.id ?? null,
            appointmentId = visit?.id ?? null;
          let eventType: typeof events.$inferInsert.eventType = "assignment_created";
          const details: Record<string, unknown> = { actorName: principal.user.fullName };
          const notifications: {
            kind: typeof notificationOutbox.$inferInsert.kind;
            recipientEmail: string;
          }[] = [];
          const notifyTechnician = (
            id: string,
            kind: typeof notificationOutbox.$inferInsert.kind,
          ) => {
            const user = locked.records.find((user) => user.id === id);
            if (user) notifications.push({ kind, recipientEmail: user.email });
          };
          if (action === "assign" || action === "reassign") {
            const technician = assertEligible(locked, input.technicianId!);
            if (action === "reassign" && technician.id === source!.technicianId)
              throw new AppError(
                400,
                "SAME_TECHNICIAN",
                "Choose a different technician for reassignment.",
              );
            const selected = await tx
              .select({ id: items.id })
              .from(items)
              .where(and(eq(items.requestId, requestId), inArray(items.id, input.requestItemIds!)))
              .orderBy(asc(items.id))
              .for("share");
            if (selected.length !== input.requestItemIds!.length)
              throw new AppError(
                400,
                "INVALID_SERVICE_SCOPE",
                "Choose service types from this request.",
              );
            if (
              action === "reassign" &&
              input.requestItemIds!.some(
                (id) =>
                  !allScopes.some(
                    (scope) => scope.requestItemId === id && scope.assignmentId === source!.id,
                  ),
              )
            )
              throw changed();
            const destination = await activeGroup(
              tx,
              requestId,
              technician.id,
              principal.user.id,
              now,
            );
            if (
              action === "assign" &&
              input.requestItemIds!.some((id) =>
                allScopes.some(
                  (scope) => scope.requestItemId === id && scope.assignmentId !== destination.id,
                ),
              )
            )
              throw new AppError(
                409,
                "ASSIGNMENT_CONFLICT",
                "One of these services is already assigned. Use Reassign to change its technician.",
              );
            const additions = input.requestItemIds!.filter(
              (id) =>
                !allScopes.some(
                  (scope) => scope.requestItemId === id && scope.assignmentId === destination.id,
                ),
            );
            if (!additions.length)
              throw new AppError(
                409,
                "NO_CHANGE",
                "These services are already assigned to this technician.",
              );
            if (action === "reassign") {
              await tx
                .update(scopes)
                .set({ releasedAt: now })
                .where(
                  and(
                    eq(scopes.assignmentId, source!.id),
                    inArray(scopes.requestItemId, additions),
                    isNull(scopes.releasedAt),
                  ),
                );
              const ended = await bumpGroup(tx, source!.id, principal.user.id, now);
              details.sourceAssignmentId = source!.id;
              details.cancelledAppointments = ended.cancelled;
              notifyTechnician(source!.technicianId, "technician_assignment_ended");
              eventType = "assignment_reassigned";
            } else
              eventType = allScopes.some((scope) => scope.assignmentId === destination.id)
                ? "assignment_changed"
                : "assignment_created";
            await tx.insert(scopes).values(
              additions.map((requestItemId) => ({
                assignmentId: destination.id,
                requestId,
                requestItemId,
                createdAt: now,
              })),
            );
            if (!destination.newlyCreated)
              await bumpGroup(tx, destination.id, principal.user.id, now);
            assignmentId = destination.id;
            details.requestItemIds = additions;
            notifications.push({ kind: "technician_assignment", recipientEmail: technician.email });
          } else if (action === "end") {
            if (!allScopes.some((scope) => scope.assignmentId === source!.id)) throw changed();
            await tx
              .update(scopes)
              .set({ releasedAt: now })
              .where(and(eq(scopes.assignmentId, source!.id), isNull(scopes.releasedAt)));
            const ended = await bumpGroup(tx, source!.id, principal.user.id, now);
            details.cancelledAppointments = ended.cancelled;
            notifyTechnician(source!.technicianId, "technician_assignment_ended");
            eventType = "assignment_ended";
          } else {
            if (!allScopes.some((scope) => scope.assignmentId === source!.id)) throw changed();
            if (action === "cancel") {
              await tx
                .update(appointments)
                .set({
                  status: "cancelled",
                  cancelledAt: now,
                  updatedAt: now,
                  updatedBy: principal.user.id,
                  version: visit!.version + 1,
                })
                .where(eq(appointments.id, visit!.id));
              eventType = "appointment_cancelled";
              details.previousDate = savedInspectionDate(visit!);
            } else {
              assertEligible(locked, source!.technicianId);
              if (input.inspectionDate! < serviceDate(now))
                throw new AppError(
                  400,
                  "PAST_APPOINTMENT",
                  "Choose today or a future inspection date.",
                );
              const values = {
                inspectionDate: input.inspectionDate!,
                startsAt: null,
                endsAt: null,
                timezone: null,
                updatedAt: now,
                updatedBy: principal.user.id,
              };
              if (visit) {
                details.previousDate = savedInspectionDate(visit);
                if (visit.startsAt && visit.endsAt)
                  details.previousTime = {
                    startsAt: visit.startsAt.toISOString(),
                    endsAt: visit.endsAt.toISOString(),
                    timezone: visit.timezone,
                  };
                await tx
                  .update(appointments)
                  .set({ ...values, version: visit.version + 1 })
                  .where(eq(appointments.id, visit.id));
                eventType = "appointment_rescheduled";
              } else {
                const [created] = await tx
                  .insert(appointments)
                  .values({
                    ...values,
                    assignmentId: source!.id,
                    createdBy: principal.user.id,
                    createdAt: now,
                  })
                  .returning({ id: appointments.id });
                appointmentId = created.id;
                eventType = "appointment_scheduled";
              }
              details.inspectionDate = input.inspectionDate;
            }
            notifyTechnician(source!.technicianId, "technician_appointment");
          }
          const status = beforeEstimate ? await requestProgress(tx, requestId) : request.status;
          await tx
            .update(requests)
            .set({ status, version: request.version + 1, updatedAt: now })
            .where(eq(requests.id, requestId));
          if (JSON.stringify(details).length > 4000)
            throw new Error("Operation audit exceeds supported size");
          const [event] = await tx
            .insert(events)
            .values({
              requestId,
              requestVersion: request.version + 1,
              eventType,
              fromStatus: request.status,
              toStatus: status,
              fromPriority: request.priority,
              toPriority: request.priority,
              actorUserId: principal.user.id,
              actorRole: "staff",
              assignmentId,
              appointmentId,
              operationKey: input.operationKey,
              payloadHash: hash,
              details,
              createdAt: now,
            })
            .returning({ id: events.id });
          if (
            ["assign", "reassign", "schedule", "reschedule", "cancel"].includes(action) ||
            Number(details.cancelledAppointments) > 0
          ) {
            const [customer] = await tx
              .select({ email: users.email })
              .from(users)
              .where(eq(users.id, request.customerId));
            if (customer)
              notifications.push({
                kind:
                  action === "assign" || action === "reassign"
                    ? "customer_assignment"
                    : "customer_appointment",
                recipientEmail: customer.email,
              });
          }
          const unique = [
            ...new Map(
              notifications.map((job) => [`${job.kind}:${job.recipientEmail}`, job]),
            ).values(),
          ];
          if (unique.length)
            await tx.insert(notificationOutbox).values(
              notificationJobs(
                unique.map((job) => ({
                  ...job,
                  requestId,
                  eventId: event.id,
                  createdAt: now,
                  updatedAt: now,
                })),
              ),
            );
          if ((action === "schedule" || action === "reschedule") && input.inspectionDate) {
            const reminderAt = visitReminderAt(input.inspectionDate);
            // Near-term bookings already receive the immediate appointment email.
            if (reminderAt > now) {
              const reminders = unique.flatMap((job) => {
                const kind =
                  job.kind === "customer_appointment"
                    ? ("customer_visit_reminder" as const)
                    : job.kind === "technician_appointment"
                      ? ("technician_visit_reminder" as const)
                      : null;
                return kind
                  ? [
                      {
                        ...job,
                        kind,
                        requestId,
                        eventId: event.id,
                        nextAttemptAt: reminderAt,
                        createdAt: now,
                        updatedAt: now,
                      },
                    ]
                  : [];
              });
              if (reminders.length)
                await tx
                  .insert(notificationOutbox)
                  .values(notificationJobs(reminders))
                  .onConflictDoNothing();
            }
          }
          const noticeTechnicianIds = locked.records
            .filter(
              (user) =>
                user.role === "technician" &&
                unique.some((job) => job.recipientEmail === user.email),
            )
            .map((user) => user.id);
          await createNotices(
            tx,
            {
              requestId,
              sourceKey: `assignment:${event.id}`,
              title: ["schedule", "reschedule", "cancel"].includes(action)
                ? "Service visit updated"
                : "Assigned services updated",
              body: `Request AV-${request.requestNumber.toString().padStart(6, "0")} has an update.`,
              userIds: [
                ...noticeTechnicianIds,
                ...(unique.some((job) => job.kind === "customer_appointment")
                  ? [request.customerId]
                  : []),
              ],
            },
            now,
            principal.user.id,
          );
          return { requestId, replayed: false };
        }),
      );
    },
  };
}
