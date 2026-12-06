import { and, asc, desc, eq, gte, inArray, isNull, lt, ne, sql } from "drizzle-orm";
import type { Database } from "../../db/index.js";
import type { Principal } from "../auth/auth.types.js";
import {
  serviceRequests as requests,
  serviceRequestItems as items,
  serviceCategories as categories,
  serviceEstimates as estimates,
  serviceEstimateItems as lines,
  serviceEstimateParts as parts,
  serviceAppointments as visits,
  serviceAssignments as groups,
  serviceAssignmentItems as scopes,
  serviceRequestAttachments as attachments,
  serviceRequestEvents as events,
  serviceReports as reports,
  serviceReportAttachments as reportFiles,
  mediaAssets,
  users,
} from "../../db/schema/index.js";
import { workRole } from "../work/work.policy.js";
import { AppError } from "../../middleware/errors.js";
import { workSnapshot, responseFor } from "../work/work.snapshot.js";
import type { WorkSnapshot } from "../work/work.snapshot.js";
import { inspectionDateSql, serviceDate } from "../assignments/inspection-date.js";
import { readAssignmentViews } from "../assignments/assignments.read.repository.js";
import { avatarJoin, picture, reference, customerServices } from "./customer.projection.js";

export function createCustomerRepository(db: Database, cloudName?: string) {
  async function owned(principal: Principal, id: string) {
    workRole(principal, ["customer"]);
    const [row] = await db
      .select()
      .from(requests)
      .where(and(eq(requests.id, id), eq(requests.customerId, principal.user.id)))
      .limit(1);
    if (!row)
      throw new AppError(404, "REQUEST_NOT_FOUND", "This service request is not available.");
    return row;
  }
  const namesFor = (id: string) =>
    db
      .select({ id: items.id, name: categories.name })
      .from(items)
      .innerJoin(categories, eq(categories.id, items.categoryId))
      .where(eq(items.requestId, id))
      .orderBy(asc(items.position));

  async function sharedCompletions(
    snapshot: WorkSnapshot,
    names: { id: string; name: string }[],
    pendingOnly: boolean,
  ) {
    const shared = [
      ...new Map(
        snapshot.completion
          .filter(
            ({ report, itemId }) =>
              report.status === "accepted" &&
              report.outcome === "completed" &&
              report.customerSummary &&
              report.estimateId === snapshot.published?.id &&
              (!pendingOnly || responseFor(snapshot, itemId)?.decision !== "confirmed"),
          )
          .map(({ report }) => [report.id, report]),
      ).values(),
    ];
    const files = shared.length
      ? await db
          .select({
            id: reportFiles.id,
            reportId: reportFiles.reportId,
            filename: reportFiles.filename,
            kind: mediaAssets.resourceType,
          })
          .from(reportFiles)
          .innerJoin(mediaAssets, eq(mediaAssets.id, reportFiles.mediaAssetId))
          .where(
            and(
              inArray(
                reportFiles.reportId,
                shared.map((row) => row.id),
              ),
              eq(reportFiles.customerVisible, true),
              eq(mediaAssets.status, "ready"),
              eq(mediaAssets.deliveryType, "authenticated"),
            ),
          )
          .orderBy(asc(reportFiles.position))
      : [];
    return shared.map((report) => ({
      id: report.id,
      version: report.version,
      revision: report.revision,
      actualDate: report.actualDate,
      summary: report.customerSummary!,
      services: snapshot.completion
        .filter((row) => row.report.id === report.id)
        .map((row) => ({
          id: row.itemId,
          name: names.find((item) => item.id === row.itemId)?.name ?? "Service",
          decision: responseFor(snapshot, row.itemId)?.decision ?? null,
          note: responseFor(snapshot, row.itemId)?.note ?? null,
        })),
      attachments: files
        .filter((file) => file.reportId === report.id)
        .map((file) => ({
          id: file.id,
          filename: file.filename,
          kind: file.kind,
          contentUrl: `/api/v1/service-work/reports/${report.id}/attachments/${file.id}/content`,
        })),
    }));
  }
  async function overview(principal: Principal, id: string) {
    const request = await owned(principal, id);
    const snapshot = await workSnapshot(db, id, request);
    const names = await namesFor(id);
    const technicians = snapshot.assignments.length
      ? await db
          .select({
            id: users.id,
            publicId: mediaAssets.publicId,
            fullName: users.fullName,
            email: users.email,
            phone: users.phone,
            secondaryPhone: users.secondaryPhone,
          })
          .from(users)
          .leftJoin(mediaAssets, avatarJoin)
          .where(
            inArray(
              users.id,
              snapshot.assignments.map((group) => group.technicianId),
            ),
          )
      : [];
    const [nextVisit] =
      request.status !== "closed" && snapshot.assignments.length
        ? await db
            .select({
              id: visits.id,
              inspectionDate: inspectionDateSql,
              technicianName: users.fullName,
            })
            .from(visits)
            .innerJoin(groups, eq(groups.id, visits.assignmentId))
            .innerJoin(users, eq(users.id, groups.technicianId))
            .where(
              and(
                eq(groups.requestId, id),
                eq(groups.status, "active"),
                eq(visits.status, "scheduled"),
                gte(inspectionDateSql, serviceDate(new Date())),
              ),
            )
            .orderBy(asc(inspectionDateSql), asc(visits.id))
            .limit(1)
        : [];
    const estimate = snapshot.published;
    return {
      viewerId: principal.user.id,
      id,
      reference: reference(request.requestNumber),
      status: request.status,
      version: request.version,
      priority: request.priority,
      city: request.city,
      createdAt: request.createdAt,
      updatedAt: request.updatedAt,
      services: customerServices(snapshot, names),
      assignments: snapshot.assignments.map((group) => {
        const tech = technicians.find((person) => person.id === group.technicianId);
        return {
          id: group.id,
          name: group.name,
          email: tech?.email ?? null,
          phone: tech?.phone ?? null,
          secondaryPhone: tech?.secondaryPhone ?? null,
          avatarUrl: picture(cloudName, tech?.publicId ?? null),
          services: snapshot.items
            .filter((scope) => scope.assignmentId === group.id)
            .map(
              (scope) => names.find((item) => item.id === scope.requestItemId)?.name ?? "Service",
            ),
        };
      }),
      nextVisit: nextVisit ?? null,
      currentEstimate: estimate
        ? {
            id: estimate.id,
            version: estimate.version,
            revision: estimate.revision,
            status: estimate.status,
            totalCents: estimate.totalCents,
            currency: estimate.currency,
            parts: snapshot.parts.map((part) => ({
              id: part.id,
              description: part.description,
              quantity: part.quantity,
              requestItemId: part.requestItemId,
              ready: !!part.readyAt || snapshot.legacyPartsReady,
            })),
          }
        : null,
      completions:
        request.status === "closed" ? [] : await sharedCompletions(snapshot, names, true),
    };
  }

  async function estimate(principal: Principal, id: string) {
    workRole(principal, ["customer"]);
    const [row] = await db
      .select({
        estimate: estimates,
        requestId: requests.id,
        reference: requests.requestNumber,
        status: requests.status,
        version: requests.version,
      })
      .from(estimates)
      .innerJoin(requests, eq(requests.id, estimates.requestId))
      .where(
        and(
          eq(estimates.id, id),
          eq(requests.customerId, principal.user.id),
          ne(estimates.status, "draft"),
        ),
      )
      .limit(1);
    if (!row) throw new AppError(404, "ESTIMATE_NOT_FOUND", "This estimate is not available.");
    const [current] = await db
      .select({ id: estimates.id })
      .from(estimates)
      .where(and(eq(estimates.requestId, row.requestId), ne(estimates.status, "draft")))
      .orderBy(desc(estimates.revision))
      .limit(1);
    const serviceRows = await db
      .select({ id: items.id, name: categories.name, workStartedAt: items.workStartedAt })
      .from(items)
      .innerJoin(categories, eq(categories.id, items.categoryId))
      .where(eq(items.requestId, row.requestId))
      .orderBy(asc(items.position));
    const detailLines = await db
      .select({
        description: lines.description,
        quantity: lines.quantity,
        unitCents: lines.unitCents,
      })
      .from(lines)
      .where(eq(lines.estimateId, id))
      .orderBy(asc(lines.position));
    const detailParts = await db
      .select()
      .from(parts)
      .where(eq(parts.estimateId, id))
      .orderBy(asc(parts.position));
    const legacyReady =
      !serviceRows.some((item) => item.workStartedAt) &&
      [
        "ready_for_repair",
        "repair_in_progress",
        "completion_review",
        "awaiting_customer_confirmation",
        "completion_issue_reported",
        "ready_to_close",
        "closed",
      ].includes(row.status);
    return {
      viewerId: principal.user.id,
      requestId: row.requestId,
      reference: reference(row.reference),
      version: row.version,
      status: row.status,
      currentEstimateId: current?.id ?? null,
      services: serviceRows.map(({ id, name }) => ({ id, name })),
      estimate: {
        id,
        revision: row.estimate.revision,
        version: row.estimate.version,
        status: row.estimate.status,
        scope: row.estimate.scope,
        notes: row.estimate.notes,
        currency: row.estimate.currency,
        totalCents: row.estimate.totalCents,
        sentAt: row.estimate.sentAt,
        decidedAt: row.estimate.decidedAt,
        decisionNote: row.estimate.decisionNote,
        items: detailLines,
        parts: detailParts.map((part) => ({
          id: part.id,
          description: part.description,
          quantity: part.quantity,
          requestItemId: part.requestItemId,
          ready: !!part.readyAt || (current?.id === id && legacyReady),
        })),
      },
    };
  }

  async function appointment(principal: Principal, id: string) {
    workRole(principal, ["customer"]);
    const [row] = await db
      .select({
        id: visits.id,
        assignmentId: groups.id,
        requestId: requests.id,
        number: requests.requestNumber,
        status: visits.status,
        requestStatus: requests.status,
        assignmentStatus: groups.status,
        inspectionDate: inspectionDateSql,
        technicianName: users.fullName,
        publicId: mediaAssets.publicId,
        technicianPhone: users.phone,
        technicianEmail: users.email,
        streetAddress: requests.streetAddress,
        city: requests.city,
        stateCode: requests.stateCode,
        postalCode: requests.postalCode,
        latitude: requests.latitude,
        longitude: requests.longitude,
      })
      .from(visits)
      .innerJoin(groups, eq(groups.id, visits.assignmentId))
      .innerJoin(requests, eq(requests.id, groups.requestId))
      .innerJoin(users, eq(users.id, groups.technicianId))
      .leftJoin(mediaAssets, avatarJoin)
      .where(and(eq(visits.id, id), eq(requests.customerId, principal.user.id)))
      .limit(1);
    if (!row)
      throw new AppError(404, "APPOINTMENT_NOT_FOUND", "This appointment is not available.");
    const services = await db
      .select({ id: items.id, name: categories.name })
      .from(scopes)
      .innerJoin(items, eq(items.id, scopes.requestItemId))
      .innerJoin(categories, eq(categories.id, items.categoryId))
      .where(eq(scopes.assignmentId, row.assignmentId))
      .orderBy(asc(items.position));
    return {
      viewerId: principal.user.id,
      id,
      requestId: row.requestId,
      reference: reference(row.number),
      status: row.status,
      requestStatus: row.requestStatus,
      assignmentStatus: row.assignmentStatus,
      inspectionDate: row.inspectionDate,
      technician: {
        name: row.technicianName,
        avatarUrl: picture(cloudName, row.publicId),
        phone: row.technicianPhone,
        email: row.technicianEmail,
      },
      services,
      address: {
        streetAddress: row.streetAddress,
        city: row.city,
        stateCode: row.stateCode,
        postalCode: row.postalCode,
        latitude: row.latitude,
        longitude: row.longitude,
      },
    };
  }

  async function section(
    principal: Principal,
    id: string,
    kind: string,
    before?: number,
    page = 1,
  ) {
    const request = await owned(principal, id);
    if (kind === "details") {
      const legacy =
        request.description === null
          ? await db
              .select({ description: items.description, name: categories.name })
              .from(items)
              .innerJoin(categories, eq(categories.id, items.categoryId))
              .where(eq(items.requestId, id))
              .orderBy(asc(items.position))
          : [];
      return {
        description:
          request.description ??
          [
            ...legacy
              .filter((item) => item.description)
              .map((item) => `${item.name}: ${item.description}`),
            request.notes,
          ]
            .filter(Boolean)
            .join("\n\n"),
        streetAddress: request.streetAddress,
        city: request.city,
        stateCode: request.stateCode,
        postalCode: request.postalCode,
        latitude: request.latitude,
        longitude: request.longitude,
        preferredTiming: request.preferredTiming,
        createdAt: request.createdAt,
      };
    }
    if (kind === "attachments") {
      const rows = await db
        .select({
          id: attachments.id,
          filename: attachments.originalFilename,
          kind: mediaAssets.resourceType,
        })
        .from(attachments)
        .innerJoin(mediaAssets, eq(mediaAssets.id, attachments.mediaAssetId))
        .where(
          and(
            eq(attachments.requestId, id),
            eq(mediaAssets.status, "ready"),
            eq(mediaAssets.deliveryType, "authenticated"),
          ),
        )
        .orderBy(asc(attachments.position));
      return {
        attachments: rows.map((file) => ({
          ...file,
          contentUrl: `/api/v1/requests/${id}/attachments/${file.id}/content`,
        })),
      };
    }
    if (kind === "assignments")
      return {
        assignments: await readAssignmentViews(
          db,
          principal,
          eq(groups.requestId, id),
          200,
          0,
          cloudName,
        ),
      };
    if (kind === "completions") {
      const snapshot = await workSnapshot(db, id, request);
      return { completions: await sharedCompletions(snapshot, await namesFor(id), false) };
    }
    if (kind === "estimates") {
      const rows = await db
        .select({
          id: estimates.id,
          revision: estimates.revision,
          version: estimates.version,
          status: estimates.status,
          scope: estimates.scope,
          notes: estimates.notes,
          currency: estimates.currency,
          totalCents: estimates.totalCents,
          sentAt: estimates.sentAt,
          decidedAt: estimates.decidedAt,
          decisionNote: estimates.decisionNote,
          createdAt: estimates.createdAt,
        })
        .from(estimates)
        .where(and(eq(estimates.requestId, id), ne(estimates.status, "draft")))
        .orderBy(desc(estimates.revision))
        .limit(21)
        .offset((page - 1) * 20);

      const estimateIds = rows.map((r) => r.id);
      const estimateLines = estimateIds.length
        ? await db
            .select({
              id: lines.id,
              estimateId: lines.estimateId,
              description: lines.description,
              quantity: lines.quantity,
              unitCents: lines.unitCents,
            })
            .from(lines)
            .where(inArray(lines.estimateId, estimateIds))
            .orderBy(asc(lines.position))
        : [];

      const estimateParts = estimateIds.length
        ? await db
            .select({
              id: parts.id,
              estimateId: parts.estimateId,
              description: parts.description,
              quantity: parts.quantity,
              readyAt: parts.readyAt,
            })
            .from(parts)
            .where(inArray(parts.estimateId, estimateIds))
            .orderBy(asc(parts.position))
        : [];

      return {
        estimates: rows.slice(0, 20).map((est) => ({
          ...est,
          items: estimateLines
            .filter((line) => line.estimateId === est.id)
            .map(({ estimateId: _eid, ...item }) => item),
          parts: estimateParts
            .filter((part) => part.estimateId === est.id)
            .map((part) => ({
              id: part.id,
              description: part.description,
              quantity: part.quantity,
              ready: !!part.readyAt,
            })),
        })),
        hasMore: rows.length > 20,
      };
    }
    if (kind === "visits") {
      const rows = await db
        .select({
          id: visits.id,
          status: visits.status,
          assignmentId: groups.id,
          assignmentStatus: groups.status,
          inspectionDate: inspectionDateSql,
          technicianName: users.fullName,
          technicianPhone: users.phone,
          technicianSecondaryPhone: users.secondaryPhone,
          technicianEmail: users.email,
          publicId: mediaAssets.publicId,
          reportStatus: reports.status,
          reportKind: reports.kind,
        })
        .from(visits)
        .innerJoin(groups, eq(groups.id, visits.assignmentId))
        .innerJoin(users, eq(users.id, groups.technicianId))
        .leftJoin(reports, eq(reports.appointmentId, visits.id))
        .leftJoin(mediaAssets, avatarJoin)
        .where(eq(groups.requestId, id))
        .orderBy(desc(inspectionDateSql), desc(visits.id))
        .limit(21)
        .offset((page - 1) * 20);
      const assignmentIds = [...new Set(rows.map((row) => row.assignmentId))];
      const visitServices = assignmentIds.length
        ? await db
            .select({
              assignmentId: scopes.assignmentId,
              name: categories.name,
            })
            .from(scopes)
            .innerJoin(items, eq(items.id, scopes.requestItemId))
            .innerJoin(categories, eq(categories.id, items.categoryId))
            .where(and(inArray(scopes.assignmentId, assignmentIds), isNull(scopes.releasedAt)))
            .orderBy(asc(items.position))
        : [];
      return {
        visits: rows.slice(0, 20).map((row) => ({
          id: row.id,
          status: row.status,
          assignmentStatus: row.assignmentStatus,
          requestStatus: request.status,
          inspectionDate: row.inspectionDate,
          technicianName: row.technicianName,
          technicianPhone: row.technicianPhone,
          technicianSecondaryPhone: row.technicianSecondaryPhone,
          technicianEmail: row.technicianEmail,
          avatarUrl: picture(cloudName, row.publicId),
          reportStatus: row.reportStatus ?? null,
          reportKind: row.reportKind ?? null,
          services: visitServices
            .filter((s) => s.assignmentId === row.assignmentId)
            .map((s) => s.name),
          streetAddress: request.streetAddress,
          city: request.city,
          stateCode: request.stateCode,
          postalCode: request.postalCode,
        })),
        hasMore: rows.length > 20,
      };
    }
    const rows = await db
      .select({
        id: events.id,
        version: events.requestVersion,
        type: events.eventType,
        status: events.toStatus,
        createdAt: events.createdAt,
        role: events.actorRole,
        actorId: events.actorUserId,
        name: sql<
          string | null
        >`coalesce(nullif(btrim(${events.details}->>'actorName'), ''), ${users.fullName})`,
        publicId: mediaAssets.publicId,
        reportKind: reports.kind,
      })
      .from(events)
      .leftJoin(users, eq(users.id, events.actorUserId))
      .leftJoin(mediaAssets, avatarJoin)
      .leftJoin(
        reports,
        and(
          eq(reports.requestId, events.requestId),
          sql`${reports.id}::text = ${events.details}->>'reportId'`,
          ne(reports.status, "draft"),
        ),
      )
      .where(
        and(
          eq(events.requestId, id),
          sql`${events.eventType} not in ('report_draft_saved','estimate_draft_saved','service_plan_updated')`,
          before ? lt(events.requestVersion, before) : undefined,
        ),
      )
      .orderBy(desc(events.requestVersion))
      .limit(21);
    return {
      events: rows.slice(0, 20).map((row) => ({
        id: row.id,
        version: row.version,
        type: row.type,
        status: row.status,
        createdAt: row.createdAt,
        reportKind: row.reportKind,
        actor: {
          name:
            row.name ??
            `Former ${row.role === "customer" ? "customer" : row.role === "technician" ? "technician" : row.role === "admin" ? "admin" : "staff member"}`,
          role: row.role,
          avatarUrl: picture(cloudName, row.publicId),
          isYou: row.actorId === principal.user.id,
        },
      })),
      nextBefore: rows.length > 20 ? rows[19].version : null,
    };
  }
  return { overview, estimate, appointment, section };
}
export type CustomerRepository = ReturnType<typeof createCustomerRepository>;
