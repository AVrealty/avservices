import { and, asc, desc, eq, inArray, ne, or, sql } from "drizzle-orm";
import type { Database } from "../../db/index.js";
import type { Principal } from "../auth/auth.types.js";
import {
  serviceRequests as requests,
  serviceAssignments as groups,
  serviceAppointments as visits,
  serviceReports as reports,
  serviceReportItems as reportItems,
  serviceReportAttachments as files,
  serviceEstimates as estimates,
  serviceEstimateItems as estimateItems,
  serviceEstimateParts as estimateParts,
  serviceRequestItems as items,
  serviceCategories,
  mediaAssets,
  mediaUploadIntents as uploads,
  users,
  serviceCompletionResponses,
} from "../../db/schema/index.js";
import { requestReadRole, requestScope } from "../assignments/assignments.scope.js";
import {
  acceptedCoverage,
  workSnapshot,
  inspectionHash,
  customerConfirmed,
  serviceStarted,
  servicePartsReady,
  responseFor,
  completionFor,
  inspectionReadyFor,
} from "./work.snapshot.js";
import { inspectionDateSql } from "../assignments/inspection-date.js";
import { workRole } from "./work.policy.js";

export function createWorkReads(db: Database) {
  return {
    async detail(principal: Principal, requestId: string) {
      requestReadRole(principal);
      const [request] = await db
        .select({ id: requests.id, status: requests.status, version: requests.version })
        .from(requests)
        .where(and(eq(requests.id, requestId), requestScope(principal)))
        .limit(1);
      if (!request) return null;
      const snapshot = await workSnapshot(db, requestId, request),
        internal = ["staff", "admin"].includes(principal.user.role),
        technician = principal.user.role === "technician";
      const visibleGroups = technician
        ? snapshot.assignments.filter((group) => group.technicianId === principal.user.id)
        : snapshot.assignments;
      const groupIds = visibleGroups.map((group) => group.id);
      const reportScope = and(
        eq(reports.requestId, requestId),
        technician
          ? and(
              eq(reports.authorId, principal.user.id),
              groupIds.length ? inArray(reports.assignmentId, groupIds) : sql`false`,
            )
          : ne(reports.status, "draft"),
      );
      const recentReports =
        principal.user.role === "customer"
          ? []
          : await db
              .select({ report: reports, authorName: users.fullName })
              .from(reports)
              .innerJoin(users, eq(users.id, reports.authorId))
              .where(reportScope)
              .orderBy(desc(reports.createdAt), desc(reports.id))
              .limit(100);
      const missing = [...snapshot.latest, ...snapshot.completion.map((row) => row.report)]
        .filter((row) => !recentReports.some((recent) => recent.report.id === row.id))
        .map((row) => row.id);
      const extraReports =
        principal.user.role !== "customer" && missing.length
          ? await db
              .select({ report: reports, authorName: users.fullName })
              .from(reports)
              .innerJoin(users, eq(users.id, reports.authorId))
              .where(and(reportScope, inArray(reports.id, missing)))
          : [];
      const reportRows = [
          ...new Map(
            [...recentReports, ...extraReports].map((row) => [row.report.id, row]),
          ).values(),
        ],
        reportIds = reportRows.map((row) => row.report.id);
      const reportFeedback = reportRows.some((row) => row.report.kind === "completion")
        ? await db
            .select()
            .from(serviceCompletionResponses)
            .where(
              and(
                eq(serviceCompletionResponses.requestId, requestId),
                inArray(serviceCompletionResponses.reportId, reportIds),
              ),
            )
            .orderBy(desc(serviceCompletionResponses.createdAt))
        : [];
      const coverage = reportIds.length
        ? await db
            .select({
              reportId: reportItems.reportId,
              id: items.id,
              categoryName: serviceCategories.name,
            })
            .from(reportItems)
            .innerJoin(items, eq(items.id, reportItems.requestItemId))
            .innerJoin(serviceCategories, eq(serviceCategories.id, items.categoryId))
            .where(inArray(reportItems.reportId, reportIds))
        : [];
      const attachments = reportIds.length
        ? await db
            .select({
              id: files.id,
              reportId: files.reportId,
              filename: files.filename,
              mimeType: mediaAssets.mimeType,
              kind: mediaAssets.resourceType,
              size: mediaAssets.sizeBytes,
              uploadIntentId: uploads.id,
              customerVisible: files.customerVisible,
            })
            .from(files)
            .innerJoin(mediaAssets, eq(mediaAssets.id, files.mediaAssetId))
            .leftJoin(uploads, eq(uploads.mediaAssetId, mediaAssets.id))
            .where(and(inArray(files.reportId, reportIds), eq(mediaAssets.status, "ready")))
            .orderBy(asc(files.position))
        : [];
      const estimateRows = await db
        .select()
        .from(estimates)
        .where(
          and(
            eq(estimates.requestId, requestId),
            internal
              ? undefined
              : technician
                ? and(
                    eq(
                      estimates.id,
                      snapshot.published?.id ?? "00000000-0000-4000-8000-000000000000",
                    ),
                    eq(estimates.status, "accepted"),
                  )
                : ne(estimates.status, "draft"),
          ),
        )
        .orderBy(desc(estimates.revision))
        .limit(30);
      const estimateIds = estimateRows.map((row) => row.id);
      const lines =
        estimateIds.length && !technician
          ? await db
              .select()
              .from(estimateItems)
              .where(inArray(estimateItems.estimateId, estimateIds))
              .orderBy(asc(estimateItems.position))
          : [];
      const parts = estimateIds.length
        ? await db
            .select()
            .from(estimateParts)
            .where(inArray(estimateParts.estimateId, estimateIds))
            .orderBy(asc(estimateParts.position))
        : [];
      const serviceRows = await db
        .select({ id: items.id, name: serviceCategories.name })
        .from(items)
        .innerJoin(serviceCategories, eq(serviceCategories.id, items.categoryId))
        .where(eq(items.requestId, requestId));
      const appointments = groupIds.length
        ? await db
            .select({
              id: visits.id,
              assignmentId: visits.assignmentId,
              inspectionDate: inspectionDateSql,
            })
            .from(visits)
            .where(and(inArray(visits.assignmentId, groupIds), eq(visits.status, "scheduled")))
            .orderBy(desc(inspectionDateSql), desc(visits.id))
            .limit(100)
        : [];
      const publicReports = [
        ...new Map(
          snapshot.completion
            .filter(
              (row) =>
                row.report.status === "accepted" &&
                row.report.customerSummary &&
                row.report.estimateId === snapshot.published?.id &&
                (!technician || groupIds.includes(row.report.assignmentId)),
            )
            .map((row) => [row.report.id, row.report]),
        ).values(),
      ];
      const publicFiles =
        principal.user.role === "customer" && publicReports.length
          ? await db
              .select({
                id: files.id,
                reportId: files.reportId,
                filename: files.filename,
                kind: mediaAssets.resourceType,
              })
              .from(files)
              .innerJoin(mediaAssets, eq(mediaAssets.id, files.mediaAssetId))
              .where(
                and(
                  inArray(
                    files.reportId,
                    publicReports.map((row) => row.id),
                  ),
                  eq(files.customerVisible, true),
                  eq(mediaAssets.status, "ready"),
                  eq(mediaAssets.deliveryType, "authenticated"),
                ),
              )
              .orderBy(asc(files.position))
          : [];
      const ready = acceptedCoverage(snapshot, "inspection"),
        approved =
          snapshot.published?.status === "accepted" &&
          snapshot.published.inspectionHash === inspectionHash(snapshot) &&
          ready;
      return {
        viewerId: principal.user.id,
        requestId,
        version: request.version,
        status: request.status,
        inspectionReady: ready,
        completionReady: approved && acceptedCoverage(snapshot, "completion"),
        customerConfirmed: approved && customerConfirmed(snapshot),
        servicePlanEditable:
          principal.user.role === "staff" &&
          !snapshot.published &&
          request.status !== "submitted" &&
          request.status !== "closed",
        services: snapshot.selected
          .filter(
            (item) =>
              !technician ||
              snapshot.items.some(
                (scope) => scope.requestItemId === item.id && groupIds.includes(scope.assignmentId),
              ),
          )
          .map((item) => {
            const current = completionFor(snapshot, item.id),
              response = responseFor(snapshot, item.id);
            return {
              id: item.id,
              name: serviceRows.find((row) => row.id === item.id)?.name ?? "Service",
              inspectionRequired: item.inspectionRequired,
              inspectionComplete: inspectionReadyFor(snapshot, item.id),
              assigned: snapshot.items.some(
                (scope) =>
                  scope.requestItemId === item.id &&
                  snapshot.assignments.some((group) => group.id === scope.assignmentId),
              ),
              workStarted: serviceStarted(snapshot, item.id),
              partsReady: servicePartsReady(snapshot, item.id),
              completionStatus: current?.status ?? null,
              customerDecision: response?.decision ?? null,
              customerNote: response?.note ?? null,
              canStart:
                approved &&
                !serviceStarted(snapshot, item.id) &&
                servicePartsReady(snapshot, item.id) &&
                snapshot.assignments.some(
                  (group) =>
                    group.role === "technician" &&
                    group.accountStatus === "active" &&
                    group.verification === "verified" &&
                    snapshot.items.some(
                      (scope) => scope.requestItemId === item.id && scope.assignmentId === group.id,
                    ),
                ),
              canReport:
                approved &&
                serviceStarted(snapshot, item.id) &&
                (!current ||
                  current.status === "draft" ||
                  current.status === "changes_requested" ||
                  response?.decision === "issue_reported"),
            };
          }),
        completions: publicReports.map((report) => ({
          id: report.id,
          version: report.version,
          revision: report.revision,
          actualDate: report.actualDate,
          summary: report.customerSummary!,
          services: snapshot.completion
            .filter((row) => row.report.id === report.id)
            .map((row) => ({
              id: row.itemId,
              name: serviceRows.find((service) => service.id === row.itemId)?.name ?? "Service",
              decision: responseFor(snapshot, row.itemId)?.decision ?? null,
              note: responseFor(snapshot, row.itemId)?.note ?? null,
            })),
          attachments: (principal.user.role === "customer"
            ? publicFiles.filter((file) => file.reportId === report.id)
            : attachments.filter((file) => file.reportId === report.id && file.customerVisible)
          ).map((file) => ({
            id: file.id,
            filename: file.filename,
            kind: file.kind,
            contentUrl: `/api/v1/service-work/reports/${report.id}/attachments/${file.id}/content`,
          })),
        })),
        currentEstimateId: snapshot.published?.id ?? null,
        assignments: visibleGroups.map((group) => ({
          id: group.id,
          technicianName: group.name,
          services: snapshot.items
            .filter((item) => item.assignmentId === group.id)
            .map((item) => ({
              id: item.requestItemId,
              name: serviceRows.find((row) => row.id === item.requestItemId)?.name ?? "Service",
            })),
          appointments: appointments.filter((visit) => visit.assignmentId === group.id),
        })),
        reports: reportRows.map(({ report, authorName }) => ({
          id: report.id,
          assignmentId: report.assignmentId,
          appointmentId: report.appointmentId,
          kind: report.kind,
          revision: report.revision,
          version: report.version,
          status: report.status,
          outcome: report.outcome,
          actualDate: report.actualDate,
          findings: report.findings,
          recommendations: report.recommendations,
          parts: report.parts,
          reviewNote: report.reviewNote,
          customerSummary: report.customerSummary,
          canReview:
            report.status === "submitted" &&
            (report.kind === "inspection"
              ? snapshot.latest.find(
                  (row) => row.assignmentId === report.assignmentId && row.kind === report.kind,
                )?.id === report.id &&
                snapshot.selected.some(
                  (item) =>
                    item.inspectionRequired &&
                    snapshot.items.some(
                      (scope) =>
                        scope.requestItemId === item.id &&
                        scope.assignmentId === report.assignmentId,
                    ),
                )
              : snapshot.coverage.some((row) => row.reportId === report.id) &&
                snapshot.coverage
                  .filter((row) => row.reportId === report.id)
                  .every((row) => completionFor(snapshot, row.requestItemId)?.id === report.id)),
          customerResponses: reportFeedback
            .filter((response) => response.reportId === report.id)
            .map((response) => ({
              requestItemId: response.requestItemId,
              decision: response.decision,
              note: response.note,
              createdAt: response.createdAt,
            })),
          reviewedAt: report.reviewedAt,
          submittedAt: report.submittedAt,
          authorName,
          services: coverage
            .filter((item) => item.reportId === report.id)
            .map(({ id, categoryName }) => ({ id, name: categoryName })),
          attachments: attachments
            .filter((file) => file.reportId === report.id)
            .map((file) => ({
              id: file.id,
              filename: file.filename,
              mimeType: file.mimeType,
              kind: file.kind,
              sizeBytes: Number(file.size),
              customerVisible: file.customerVisible,
              ...(technician ? { uploadIntentId: file.uploadIntentId } : {}),
              contentUrl: `/api/v1/service-work/reports/${report.id}/attachments/${file.id}/content`,
            })),
        })),
        estimates: estimateRows.map((estimate) => ({
          id: estimate.id,
          revision: estimate.revision,
          version: estimate.version,
          status: estimate.status,
          scope: estimate.scope,
          notes: estimate.notes,
          sentAt: estimate.sentAt,
          decidedAt: estimate.decidedAt,
          ...(!technician ? { decisionNote: estimate.decisionNote } : {}),
          parts: parts
            .filter(
              (part) =>
                part.estimateId === estimate.id &&
                (!technician ||
                  !part.requestItemId ||
                  snapshot.items.some(
                    (item) =>
                      item.requestItemId === part.requestItemId &&
                      groupIds.includes(item.assignmentId),
                  )),
            )
            .map((part) => ({
              id: part.id,
              description: part.description,
              quantity: part.quantity,
              requestItemId: part.requestItemId,
              ready:
                !!part.readyAt ||
                (estimate.id === snapshot.published?.id && snapshot.legacyPartsReady),
            })),
          ...(!technician
            ? {
                currency: estimate.currency,
                totalCents: estimate.totalCents,
                items: lines
                  .filter((line) => line.estimateId === estimate.id)
                  .map((line) => ({
                    description: line.description,
                    quantity: line.quantity,
                    unitCents: line.unitCents,
                  })),
              }
            : {}),
        })),
      };
    },
    async reviews(
      principal: Principal,
      kind: "inspection" | "completion",
      page: number,
      limit: number,
    ) {
      workRole(principal, ["staff"]);
      const rows = await db
        .select({
          id: reports.id,
          requestId: reports.requestId,
          reference: requests.requestNumber,
          authorName: users.fullName,
          revision: reports.revision,
          actualDate: reports.actualDate,
          kind: reports.kind,
          createdAt: reports.createdAt,
        })
        .from(reports)
        .innerJoin(requests, eq(requests.id, reports.requestId))
        .innerJoin(users, eq(users.id, reports.authorId))
        .innerJoin(groups, eq(groups.id, reports.assignmentId))
        .where(
          and(
            eq(reports.kind, kind),
            eq(reports.status, "submitted"),
            kind === "inspection"
              ? sql`exists (select 1 from service_assignment_items scope inner join service_request_items item on item.id = scope.request_item_id where scope.assignment_id = ${reports.assignmentId} and scope.released_at is null and item.inspection_required = true)`
              : undefined,
            eq(groups.status, "active"),
            ne(requests.status, "closed"),
            sql`not exists (select 1 from service_reports newer where newer.assignment_id = ${reports.assignmentId} and newer.kind = ${reports.kind} and newer.revision > ${reports.revision})`,
          ),
        )
        .orderBy(asc(reports.createdAt), asc(reports.id))
        .limit(limit + 1)
        .offset((page - 1) * limit);
      return {
        reports: rows
          .slice(0, limit)
          .map((row) => ({ ...row, reference: `AV-${row.reference.toString().padStart(6, "0")}` })),
        hasMore: rows.length > limit,
      };
    },
    async estimates(principal: Principal, page: number, limit: number) {
      workRole(principal, ["customer", "staff", "admin"]);
      const rows = await db
        .select({
          id: estimates.id,
          requestId: estimates.requestId,
          reference: requests.requestNumber,
          revision: estimates.revision,
          status: estimates.status,
          totalCents: estimates.totalCents,
          currency: estimates.currency,
          ...(principal.user.role === "staff" ? { customerName: users.fullName } : {}),
          createdAt: estimates.createdAt,
          sentAt: estimates.sentAt,
          services: sql<
            string[]
          >`array(select ${serviceCategories.name} from ${items} inner join ${serviceCategories} on ${serviceCategories.id} = ${items.categoryId} where ${items.requestId} = ${requests.id} order by ${items.position})`,
        })
        .from(estimates)
        .innerJoin(requests, eq(requests.id, estimates.requestId))
        .innerJoin(users, eq(users.id, requests.customerId))
        .where(
          and(
            requestScope(principal),
            principal.user.role === "customer" ? ne(estimates.status, "draft") : undefined,
          ),
        )
        .orderBy(desc(estimates.createdAt), desc(estimates.id))
        .limit(limit + 1)
        .offset((page - 1) * limit);
      return {
        estimates: rows
          .slice(0, limit)
          .map((row) => ({ ...row, reference: `AV-${row.reference.toString().padStart(6, "0")}` })),
        hasMore: rows.length > limit,
      };
    },
    async attachment(principal: Principal, reportId: string, id: string) {
      workRole(principal, ["staff", "admin", "technician", "customer"]);
      const [row] = await db
        .select({ asset: mediaAssets, filename: files.filename })
        .from(files)
        .innerJoin(mediaAssets, eq(mediaAssets.id, files.mediaAssetId))
        .innerJoin(reports, eq(reports.id, files.reportId))
        .innerJoin(requests, eq(requests.id, reports.requestId))
        .where(
          and(
            eq(files.id, id),
            eq(reports.id, reportId),
            requestScope(principal),
            eq(mediaAssets.status, "ready"),
            eq(mediaAssets.deliveryType, "authenticated"),
            principal.user.role === "customer"
              ? and(
                  eq(reports.kind, "completion"),
                  eq(reports.status, "accepted"),
                  eq(files.customerVisible, true),
                  sql`${reports.customerSummary} is not null`,
                )
              : principal.user.role === "technician"
                ? and(
                    eq(reports.authorId, principal.user.id),
                    sql`exists (select 1 from ${groups} where ${groups.id} = ${reports.assignmentId} and ${groups.technicianId} = ${principal.user.id} and ${groups.status} = 'active')`,
                  )
                : ne(reports.status, "draft"),
          ),
        )
        .limit(1);
      if (!row) return null;
      return row;
    },
  };
}
