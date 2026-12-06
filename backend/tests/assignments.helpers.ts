import { randomUUID } from "node:crypto";
import { vi } from "vitest";
import {
  users,
  technicianProfiles,
  serviceAssignments,
  serviceAppointments,
  serviceRequestEvents,
} from "../src/db/schema/index.js";
import { makePrincipal, makeRow, now } from "./requests.helpers.js";
import { tableRow } from "./query-db.helpers.js";
import type { AssignmentsRepository } from "../src/modules/assignments/assignments.types.js";

export function assignmentFixture() {
  const principal = makePrincipal("staff"),
    technician = makePrincipal("technician").user,
    request = { ...makeRow(), status: "under_review" as const, version: 2 };
  const group: typeof serviceAssignments.$inferSelect = {
    id: randomUUID(),
    requestId: request.id,
    technicianId: technician.id,
    assignedBy: principal.user.id,
    status: "active",
    version: 1,
    endedAt: null,
    endedBy: null,
    createdAt: now,
    updatedAt: now,
  };
  const visit: typeof serviceAppointments.$inferSelect = {
    id: randomUUID(),
    assignmentId: group.id,
    inspectionDate: "2026-11-04",
    startsAt: null,
    endsAt: null,
    timezone: null,
    status: "scheduled",
    version: 1,
    createdBy: principal.user.id,
    updatedBy: principal.user.id,
    cancelledAt: null,
    createdAt: now,
    updatedAt: now,
  };
  const itemIds = [randomUUID(), randomUUID()];
  const input = {
    operationKey: randomUUID(),
    expectedRequestVersion: 2,
    technicianId: technician.id,
    requestItemIds: [itemIds[0]],
  };
  return { principal, technician, request, group, visit, itemIds, input };
}
export function lockSteps(
  fixture: ReturnType<typeof assignmentFixture>,
  verified = true,
  extra: (typeof users.$inferSelect)[] = [],
) {
  const { principal, technician } = fixture;
  const ids = [technician, ...extra];
  return [
    {
      match: /from "users".*order by.*for update/,
      rows: [principal.user, ...ids].map((user) => tableRow(users, user)),
    },
    { match: /from "users".*for update/, rows: [tableRow(users, principal.user)] },
    { match: /from "auth_sessions".*for update/, rows: [[principal.sessionId]] },
    { match: /from "auth_identities"/, rows: [[false]] },
    {
      match: /from "technician_profiles".*for share/,
      rows: ids.map((user) =>
        tableRow(technicianProfiles, {
          id: randomUUID(),
          userId: user.id,
          status: verified ? "verified" : "unverified",
          createdAt: now,
          updatedAt: now,
        }),
      ),
    },
  ];
}
export function eventRow(
  fixture: ReturnType<typeof assignmentFixture>,
  hash: string,
  overrides: Partial<typeof serviceRequestEvents.$inferSelect> = {},
) {
  return {
    id: randomUUID(),
    requestId: fixture.request.id,
    requestVersion: 3,
    eventType: "assignment_created" as const,
    fromStatus: "under_review" as const,
    toStatus: "assigned" as const,
    fromPriority: "high" as const,
    toPriority: "high" as const,
    actorUserId: fixture.principal.user.id,
    actorRole: "staff" as const,
    assignmentId: fixture.group.id,
    appointmentId: null,
    operationKey: fixture.input.operationKey,
    payloadHash: hash,
    details: {},
    createdAt: now,
    ...overrides,
  };
}
export function assignmentMocks() {
  return {
    mutate: vi.fn<AssignmentsRepository["mutate"]>(),
    forRequest: vi.fn<AssignmentsRepository["forRequest"]>().mockResolvedValue([]),
    directory: vi
      .fn<AssignmentsRepository["directory"]>()
      .mockResolvedValue({ technicians: [], hasMore: false }),
    appointments: vi
      .fn<AssignmentsRepository["appointments"]>()
      .mockResolvedValue({ appointments: [], hasMore: false }),
    assignments: vi
      .fn<AssignmentsRepository["assignments"]>()
      .mockResolvedValue({ assignments: [], hasMore: false }),
    jobSummary: vi
      .fn<AssignmentsRepository["jobSummary"]>()
      .mockResolvedValue({ total: 1, upcomingVisits: 1, highPriority: 1 }),
  } satisfies AssignmentsRepository;
}
