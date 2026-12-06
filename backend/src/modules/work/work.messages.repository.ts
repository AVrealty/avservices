import { and, desc, eq } from "drizzle-orm";
import type { Database } from "../../db/index.js";
import type { Principal } from "../auth/auth.types.js";
import {
  assignmentMessages as messages,
  serviceAssignments as assignments,
  serviceRequests as requests,
} from "../../db/schema/index.js";
import { requestScope } from "../assignments/assignments.scope.js";
import { lockOwnAssignment, lockWorkRequest, retryTransaction, workRole } from "./work.policy.js";
import { createNotices } from "../notifications/notifications.repository.js";
import { AppError } from "../../middleware/errors.js";

export function createWorkMessages(db: Database) {
  return {
    async messages(principal: Principal, assignmentId: string, page: number, limit: number) {
      workRole(principal, ["staff", "admin", "technician"]);
      const [group] = await db
        .select({ id: assignments.id })
        .from(assignments)
        .innerJoin(requests, eq(requests.id, assignments.requestId))
        .where(
          and(
            eq(assignments.id, assignmentId),
            requestScope(principal),
            principal.user.role === "technician"
              ? and(
                  eq(assignments.technicianId, principal.user.id),
                  eq(assignments.status, "active"),
                )
              : undefined,
          ),
        )
        .limit(1);
      if (!group)
        throw new AppError(404, "ASSIGNMENT_NOT_FOUND", "This conversation is not available.");
      const rows = await db
        .select({
          id: messages.id,
          senderName: messages.senderName,
          senderRole: messages.senderRole,
          body: messages.body,
          createdAt: messages.createdAt,
        })
        .from(messages)
        .where(eq(messages.assignmentId, assignmentId))
        .orderBy(desc(messages.createdAt), desc(messages.id))
        .limit(limit + 1)
        .offset((page - 1) * limit);
      return {
        viewerId: principal.user.id,
        messages: rows.slice(0, limit).reverse(),
        hasMore: rows.length > limit,
      };
    },
    async sendMessage(
      principal: Principal,
      assignmentId: string,
      input: { operationKey: string; body: string },
      hash: string,
      now: Date,
    ) {
      workRole(principal, ["staff", "technician"]);
      return retryTransaction(() =>
        db.transaction(async (tx) => {
          const [group] = await tx
            .select()
            .from(assignments)
            .where(eq(assignments.id, assignmentId));
          if (!group)
            throw new AppError(404, "ASSIGNMENT_NOT_FOUND", "This conversation is not available.");
          const request = await lockWorkRequest(tx, principal, group.requestId, now);
          await lockOwnAssignment(tx, principal, request.id, assignmentId);
          const [saved] = await tx
            .select()
            .from(messages)
            .where(
              and(
                eq(messages.senderId, principal.user.id),
                eq(messages.operationKey, input.operationKey),
              ),
            );
          if (saved) {
            if (saved.payloadHash !== hash || saved.assignmentId !== assignmentId)
              throw new AppError(
                409,
                "OPERATION_CONFLICT",
                "This message was already saved with different content.",
              );
            return { replayed: true };
          }
          if (request.status === "closed")
            throw new AppError(
              409,
              "REQUEST_CLOSED",
              "This request is closed. Its conversation is read-only.",
            );
          const [message] = await tx
            .insert(messages)
            .values({
              requestId: request.id,
              assignmentId,
              senderId: principal.user.id,
              senderName: principal.user.fullName,
              senderRole: principal.user.role,
              body: input.body,
              operationKey: input.operationKey,
              payloadHash: hash,
              createdAt: now,
            })
            .returning({ id: messages.id });
          await createNotices(
            tx,
            {
              requestId: request.id,
              assignmentId,
              sourceKey: `message:${message.id}`,
              title:
                principal.user.role === "technician"
                  ? "New technician message"
                  : "New staff message",
              body: `There is a new message on request AV-${request.requestNumber.toString().padStart(6, "0")}.`,
              staff: principal.user.role === "technician",
              userIds: principal.user.role === "staff" ? [group.technicianId] : [],
            },
            now,
            principal.user.id,
          );
          return { replayed: false };
        }),
      );
    },
  };
}
