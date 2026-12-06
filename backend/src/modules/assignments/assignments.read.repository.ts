import {
  and,
  asc,
  desc,
  eq,
  gte,
  ilike,
  inArray,
  isNull,
  lte,
  ne,
  or,
  sql,
  type SQL,
} from "drizzle-orm";
import { inspectionDateSql, serviceDate } from "./inspection-date.js";
import type { Database } from "../../db/index.js";
import {
  serviceAssignments as assignments,
  serviceAssignmentItems as scopes,
  serviceAppointments as appointments,
  serviceRequests as requests,
  serviceRequestItems as items,
  serviceCategories as categories,
  users,
  technicianProfiles,
  mediaAssets,
  serviceReports,
} from "../../db/schema/index.js";
import type { Principal } from "../auth/auth.types.js";
import type {
  AssignmentsRepository,
  AssignmentView,
  AppointmentView,
} from "./assignments.types.js";
import {
  requestReadRole,
  requestScope,
  requireTechnician,
  technicianRequestScope,
} from "./assignments.scope.js";
import { avatarUrl } from "../../services/media/cloudinary.service.js";
import { readTechnicianProfiles } from "./technician-directory.repository.js";

const reference = (number: bigint) => `AV-${number.toString().padStart(6, "0")}`;
const pattern = (search: string) => `%${search.replace(/[\\%_]/g, "\\$&")}%`;
const avatarJoin = and(
  eq(mediaAssets.id, users.avatarAssetId),
  eq(mediaAssets.uploadedBy, users.id),
  eq(mediaAssets.status, "ready"),
  eq(mediaAssets.resourceType, "image"),
  eq(mediaAssets.deliveryType, "upload"),
);
const appointmentProjection = {
  id: appointments.id,
  assignmentId: assignments.id,
  assignmentStatus: assignments.status,
  requestId: requests.id,
  number: requests.requestNumber,
  city: requests.city,
  technicianName: users.fullName,
  inspectionDate: inspectionDateSql,
  status: appointments.status,
  version: appointments.version,
  requestVersion: requests.version,
  requestStatus: requests.status,
  canManage:
    sql<boolean>`(${requests.status} not in ('submitted','closed','ready_to_close') and ${assignments.status} = 'active' and not exists (select 1 from ${serviceReports} where ${serviceReports.appointmentId} = ${appointments.id} and ${serviceReports.submittedAt} is not null))`.mapWith(
      Boolean,
    ),
};
function appointmentView(row: {
  id: string;
  assignmentId: string;
  assignmentStatus: "active" | "ended";
  requestId: string;
  number: bigint;
  city: string;
  technicianName: string;
  inspectionDate: string;
  status: "scheduled" | "cancelled";
  version: number;
  requestVersion: number;
  requestStatus?: typeof requests.$inferSelect.status;
  canManage?: boolean;
  services?: string[];
}): AppointmentView {
  const { number, ...rest } = row;
  return {
    ...rest,
    reference: reference(number),
    services: row.services ?? [],
  };
}
export async function readAssignmentViews(
  db: Database,
  principal: Principal,
  where?: SQL,
  limit = 200,
  offset = 0,
  cloudName?: string,
): Promise<AssignmentView[]> {
  requestReadRole(principal);
  const internal = ["staff", "admin"].includes(principal.user.role);
  const rows = await db
    .select({
      assignment: assignments,
      number: requests.requestNumber,
      city: requests.city,
      requestVersion: requests.version,
      fullName: users.fullName,
      email: users.email,
      phone: users.phone,
      secondaryPhone: users.secondaryPhone,
      accountStatus: users.accountStatus,
      verificationStatus: technicianProfiles.status,
      publicId: mediaAssets.publicId,
    })
    .from(assignments)
    .innerJoin(requests, eq(requests.id, assignments.requestId))
    .innerJoin(users, eq(users.id, assignments.technicianId))
    .leftJoin(technicianProfiles, eq(technicianProfiles.userId, users.id))
    .leftJoin(mediaAssets, avatarJoin)
    .where(
      and(
        where,
        requestScope(principal),
        internal ? undefined : eq(assignments.status, "active"),
        principal.user.role === "technician"
          ? eq(assignments.technicianId, principal.user.id)
          : undefined,
        principal.user.role === "technician"
          ? sql`exists (select 1 from ${scopes} where ${scopes.assignmentId} = ${assignments.id} and ${scopes.releasedAt} is null)`
          : undefined,
      ),
    )
    .orderBy(asc(assignments.status), desc(assignments.createdAt), desc(assignments.id))
    .limit(limit)
    .offset(offset);
  if (!rows.length) return [];
  const ids = rows.map((row) => row.assignment.id);
  const services = await db
    .select({
      assignmentId: scopes.assignmentId,
      id: items.id,
      categoryName: categories.name,
      releasedAt: scopes.releasedAt,
    })
    .from(scopes)
    .innerJoin(items, eq(items.id, scopes.requestItemId))
    .innerJoin(categories, eq(categories.id, items.categoryId))
    .where(and(inArray(scopes.assignmentId, ids), internal ? undefined : isNull(scopes.releasedAt)))
    .orderBy(asc(scopes.createdAt), asc(scopes.id));
  const visits = await db
    .select(appointmentProjection)
    .from(appointments)
    .innerJoin(assignments, eq(assignments.id, appointments.assignmentId))
    .innerJoin(requests, eq(requests.id, assignments.requestId))
    .innerJoin(users, eq(users.id, assignments.technicianId))
    .where(inArray(appointments.assignmentId, ids))
    .orderBy(asc(inspectionDateSql), asc(appointments.id));
  return rows.map((row) => ({
    id: row.assignment.id,
    requestId: row.assignment.requestId,
    reference: reference(row.number),
    city: row.city,
    status: row.assignment.status,
    version: row.assignment.version,
    createdAt: row.assignment.createdAt.toISOString(),
    endedAt: row.assignment.endedAt?.toISOString() ?? null,
    technician: {
      fullName: row.fullName,
      avatarUrl: avatarUrl(cloudName, row.publicId),
      email: row.email,
      phone: row.phone,
      secondaryPhone: row.secondaryPhone,
      ...(internal
        ? {
            id: row.assignment.technicianId,
            eligible: row.accountStatus === "active" && row.verificationStatus === "verified",
          }
        : {}),
    },
    services: services
      .filter((item) => item.assignmentId === row.assignment.id)
      .map(({ assignmentId: _id, ...item }) => ({
        ...item,
        releasedAt: item.releasedAt?.toISOString() ?? null,
      })),
    appointments: visits
      .filter((visit) => visit.assignmentId === row.assignment.id)
      .map(appointmentView),
  }));
}
export function createAssignmentReads(
  db: Database,
  cloudName?: string,
): Pick<
  AssignmentsRepository,
  "forRequest" | "directory" | "appointments" | "assignments" | "jobSummary"
> {
  return {
    forRequest(principal, requestId) {
      return readAssignmentViews(
        db,
        principal,
        eq(assignments.requestId, requestId),
        200,
        0,
        cloudName,
      );
    },
    async directory(filters, now) {
      const rows = await db
        .select({
          id: users.id,
          fullName: users.fullName,
          accountStatus: users.accountStatus,
          verificationStatus: technicianProfiles.status,
          publicId: mediaAssets.publicId,
          activeAssignments:
            sql<number>`(select count(*) from ${assignments} inner join ${requests} on ${requests.id} = ${assignments.requestId} where ${assignments.technicianId} = ${users.id} and ${assignments.status} = 'active' and ${requests.status} <> 'closed')`.mapWith(
              Number,
            ),
          upcomingVisits:
            sql<number>`(select count(*) from ${appointments} inner join ${assignments} on ${assignments.id} = ${appointments.assignmentId} inner join ${requests} on ${requests.id} = ${assignments.requestId} where ${assignments.technicianId} = ${users.id} and ${assignments.status} = 'active' and ${requests.status} <> 'closed' and ${appointments.status} = 'scheduled' and ${inspectionDateSql} >= ${serviceDate(now)})`.mapWith(
              Number,
            ),
        })
        .from(users)
        .leftJoin(technicianProfiles, eq(technicianProfiles.userId, users.id))
        .leftJoin(mediaAssets, avatarJoin)
        .where(
          and(
            eq(users.role, "technician"),
            filters.technicianId ? eq(users.id, filters.technicianId) : undefined,
            filters.eligibleOnly
              ? and(eq(users.accountStatus, "active"), eq(technicianProfiles.status, "verified"))
              : undefined,
            filters.search ? ilike(users.fullName, pattern(filters.search)) : undefined,
          ),
        )
        .orderBy(asc(users.fullName), asc(users.id))
        .limit(filters.limit + 1)
        .offset((filters.page - 1) * filters.limit);
      const profiles = filters.includeDetails
        ? await readTechnicianProfiles(
            db,
            rows.slice(0, filters.limit).map((row) => row.id),
            now,
          )
        : undefined;
      return {
        technicians: rows.slice(0, filters.limit).map(({ publicId, ...row }) => ({
          ...row,
          avatarUrl: avatarUrl(cloudName, publicId),
          eligible: row.accountStatus === "active" && row.verificationStatus === "verified",
          ...(profiles ? { profile: profiles.get(row.id) } : {}),
        })),
        hasMore: rows.length > filters.limit,
      };
    },
    async appointments(principal, filters) {
      requestReadRole(principal);
      const rows = await db
        .select({
          ...appointmentProjection,
          services: sql<
            string[]
          >`array(select ${categories.name} from ${scopes} inner join ${items} on ${items.id} = ${scopes.requestItemId} inner join ${categories} on ${categories.id} = ${items.categoryId} where ${scopes.assignmentId} = ${assignments.id} and ${scopes.releasedAt} is null order by ${items.position})`,
        })
        .from(appointments)
        .innerJoin(assignments, eq(assignments.id, appointments.assignmentId))
        .innerJoin(requests, eq(requests.id, assignments.requestId))
        .innerJoin(users, eq(users.id, assignments.technicianId))
        .where(
          and(
            requestScope(principal),
            gte(inspectionDateSql, filters.from),
            lte(inspectionDateSql, filters.to),
            filters.technicianId ? eq(assignments.technicianId, filters.technicianId) : undefined,
            principal.user.role === "technician"
              ? and(
                  eq(assignments.technicianId, principal.user.id),
                  eq(assignments.status, "active"),
                  eq(appointments.status, "scheduled"),
                  ne(requests.status, "closed"),
                )
              : undefined,
          ),
        )
        .orderBy(asc(inspectionDateSql), asc(appointments.id))
        .limit(filters.limit + 1)
        .offset((filters.page - 1) * filters.limit);
      return {
        appointments: rows.slice(0, filters.limit).map(appointmentView),
        hasMore: rows.length > filters.limit,
      };
    },
    async assignments(principal, filters) {
      const needle = pattern(filters.search),
        number = /^(?:AV-)?\d{1,18}$/i.test(filters.search)
          ? BigInt(filters.search.replace(/^AV-/i, ""))
          : null;
      const rows = await readAssignmentViews(
        db,
        principal,
        and(
          filters.status ? eq(assignments.status, filters.status) : undefined,
          filters.technicianId ? eq(assignments.technicianId, filters.technicianId) : undefined,
          filters.search
            ? or(
                ilike(users.fullName, needle),
                ilike(requests.city, needle),
                number !== null ? eq(requests.requestNumber, number) : undefined,
              )
            : undefined,
        ),
        filters.limit + 1,
        (filters.page - 1) * filters.limit,
        cloudName,
      );
      return { assignments: rows.slice(0, filters.limit), hasMore: rows.length > filters.limit };
    },
    async jobSummary(principal, now) {
      requireTechnician(principal);
      const [counts] = await db
        .select({
          total: sql<number>`count(*)`.mapWith(Number),
          highPriority: sql<number>`count(*) filter (where ${requests.priority} = 'high')`.mapWith(
            Number,
          ),
        })
        .from(requests)
        .where(technicianRequestScope(principal.user.id));
      const [visits] = await db
        .select({ count: sql<number>`count(*)`.mapWith(Number) })
        .from(appointments)
        .innerJoin(assignments, eq(assignments.id, appointments.assignmentId))
        .innerJoin(requests, eq(requests.id, assignments.requestId))
        .where(
          and(
            technicianRequestScope(principal.user.id),
            eq(assignments.technicianId, principal.user.id),
            eq(assignments.status, "active"),
            eq(appointments.status, "scheduled"),
            ne(requests.status, "closed"),
            gte(inspectionDateSql, serviceDate(now)),
          ),
        );
      return { ...counts, upcomingVisits: visits.count };
    },
  };
}
