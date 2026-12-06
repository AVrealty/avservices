import { and, desc, eq, inArray, isNull, lte, or, sql } from "drizzle-orm";
import type { Database } from "../../db/index.js";
import type { Principal } from "../auth/auth.types.js";
import type { RequestTransaction } from "../requests/requests.policy.js";
import {
  users,
  userNotifications as notifications,
  serviceRequests,
  serviceAssignments,
  serviceAssignmentItems,
} from "../../db/schema/index.js";
import { requestReadRole, technicianRequestScope } from "../assignments/assignments.scope.js";
import { AppError } from "../../middleware/errors.js";
import { requestRole } from "../requests/requests.policy.js";

const notificationRole = (principal: Principal) =>
  principal.user.role === "technician"
    ? requestRole(principal, "technician")
    : requestReadRole(principal);

export type Notice = {
  requestId: string;
  sourceKey: string;
  title: string;
  body: string;
  assignmentId?: string;
  userIds?: string[];
  staff?: boolean;
};
export async function createNotices(
  tx: RequestTransaction,
  notice: Notice,
  now: Date,
  excludeUserId?: string,
) {
  const ids = notice.userIds ?? [];
  if (!notice.staff && !ids.length) return;
  const recipients = await tx
    .select({ id: users.id })
    .from(users)
    .where(
      and(
        eq(users.accountStatus, "active"),
        or(
          ids.length ? inArray(users.id, ids) : undefined,
          notice.staff ? eq(users.role, "staff") : undefined,
        ),
      ),
    );
  const values = recipients
    .filter((row) => row.id !== excludeUserId)
    .map((row) => ({
      userId: row.id,
      requestId: notice.requestId,
      assignmentId: notice.assignmentId ?? null,
      sourceKey: notice.sourceKey,
      title: notice.title,
      body: notice.body,
      createdAt: now,
    }));
  if (values.length)
    await tx
      .insert(notifications)
      .values(values)
      .onConflictDoNothing({ target: [notifications.userId, notifications.sourceKey] });
}
function scope(principal: Principal) {
  const role = principal.user.role;
  return and(
    eq(notifications.userId, principal.user.id),
    sql`exists (select 1 from ${serviceRequests} where ${serviceRequests.id} = ${notifications.requestId} ${role === "customer" ? sql`and ${serviceRequests.customerId} = ${principal.user.id}` : role === "technician" ? sql`and ${technicianRequestScope(principal.user.id)}` : sql``})`,
    role === "technician"
      ? sql`(${notifications.assignmentId} is null or exists (select 1 from ${serviceAssignments} inner join ${serviceAssignmentItems} on ${serviceAssignmentItems.assignmentId} = ${serviceAssignments.id} where ${serviceAssignments.id} = ${notifications.assignmentId} and ${serviceAssignments.technicianId} = ${principal.user.id} and ${serviceAssignments.status} = 'active' and ${serviceAssignmentItems.releasedAt} is null))`
      : undefined,
  );
}
export function createNotificationsRepository(db: Database) {
  return {
    async list(principal: Principal, page: number, limit: number, now: Date) {
      notificationRole(principal);
      const where = scope(principal);
      const [counts] = await db
        .select({ unread: sql<number>`count(*)`.mapWith(Number) })
        .from(notifications)
        .where(and(where, isNull(notifications.readAt)));
      const rows = await db
        .select({
          id: notifications.id,
          requestId: notifications.requestId,
          title: notifications.title,
          body: notifications.body,
          readAt: notifications.readAt,
          createdAt: notifications.createdAt,
        })
        .from(notifications)
        .where(where)
        .orderBy(desc(notifications.createdAt), desc(notifications.id))
        .limit(limit + 1)
        .offset((page - 1) * limit);
      return {
        userId: principal.user.id,
        asOf: now.toISOString(),
        unread: counts.unread,
        hasMore: rows.length > limit,
        notifications: rows.slice(0, limit).map((row) => ({
          ...row,
          href: `/${principal.user.role}/${principal.user.role === "technician" ? "jobs" : "requests"}/${row.requestId}`,
        })),
      };
    },
    async read(principal: Principal, id: string, now: Date) {
      notificationRole(principal);
      const [row] = await db
        .update(notifications)
        .set({ readAt: now })
        .where(and(scope(principal), eq(notifications.id, id)))
        .returning({ id: notifications.id });
      if (!row)
        throw new AppError(
          404,
          "NOTIFICATION_NOT_FOUND",
          "This notification is no longer available.",
        );
    },
    async readAll(principal: Principal, before: Date, now: Date) {
      notificationRole(principal);
      if (before > now)
        throw new AppError(400, "INVALID_DATE", "Refresh your notifications before continuing.");
      await db
        .update(notifications)
        .set({ readAt: now })
        .where(
          and(scope(principal), isNull(notifications.readAt), lte(notifications.createdAt, before)),
        );
    },
  };
}
