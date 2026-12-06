import { Fragment, useContext, useEffect, useState } from "react";
import { api, errorMessage, type Role } from "@/services/auth";
import type { SavedRequest } from "@/types/requests";
import type { ServiceWork, WorkReport, WorkResult } from "@/types/work";
import { DashboardSessionContext } from "@/components/dashboard/dashboardSessionContext";
import { AuthNotice } from "@/components/auth/AuthNotice";
import { requestStatusLabel } from "@/utils/requestLabels";
import { useWorkOperation } from "./useWorkOperation";
import { WorkFeedback } from "./WorkFeedback";
import { ReportEditor } from "./ReportEditor";
import { ReportCard } from "./ReportCard";
import { EstimateEditor } from "./EstimateEditor";
import { EstimateCard } from "./EstimateCard";
import { AssignmentMessages } from "./AssignmentMessages";
import { ServicePlan } from "./ServicePlan";
import { ServiceProgress } from "./ServiceProgress";
import { CompletionCard } from "./CompletionCard";
import { PaymentCard } from "./PaymentCard";
import { ServiceNotificationForm } from "./ServiceNotificationForm";

export function LiveWorkflowPanel({
  request,
  role,
  onUpdated,
  onRefresh,
}: {
  request: SavedRequest;
  role: Role;
  onUpdated: (request: SavedRequest) => void;
  onRefresh?: () => void;
}) {
  const context = useContext(DashboardSessionContext),
    viewerId = context?.session.user.id;
  const [result, setResult] = useState<{ work?: ServiceWork; error?: string } | null>(null),
    [retry, setRetry] = useState(0),
    [revising, setRevising] = useState(false);
  const refresh = () => {
    setRetry((value) => value + 1);
    onRefresh?.();
  };
  useEffect(() => {
    let active = true;
    api<{ work: ServiceWork }>(`/service-work/requests/${request.id}`)
      .then((data) => {
        if (data.work?.viewerId !== viewerId)
          throw new Error("Your account changed. Reload this page.");
        if (active) setResult({ work: data.work });
      })
      .catch((cause) => {
        if (active) setResult({ error: errorMessage(cause) });
      });
    return () => {
      active = false;
    };
  }, [request.id, request.version, retry, viewerId]);
  function saved(data: WorkResult) {
    setResult({ work: data.work });
    onUpdated(data.request);
    setRevising(false);
  }
  const operation = useWorkOperation(request.id, result?.work?.version ?? request.version, saved);
  const work = result?.work && result.work.viewerId === viewerId ? result.work : undefined;
  const draft = work?.estimates.find((estimate) => estimate.status === "draft"),
    published = work?.estimates.find((estimate) => estimate.id === work.currentEstimateId);
  const estimatesEditable =
    !!work?.inspectionReady &&
    !work.services?.some((service) => service.workStarted) &&
    ![
      "closed",
      "repair_in_progress",
      "completion_review",
      "awaiting_customer_confirmation",
      "completion_issue_reported",
      "ready_to_close",
    ].includes(work.status);
  const latest = (assignmentId: string, kind: WorkReport["kind"]) =>
    work?.reports
      .filter((report) => report.assignmentId === assignmentId && report.kind === kind)
      .sort((a, b) => b.revision - a.revision)[0];
  return (
    <section
      className="space-y-5 rounded-xl border border-line bg-white p-6 sm:p-8"
      aria-label="Service progress"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xl">Service progress</h2>
        <button className="text-sm font-semibold text-brand underline" onClick={refresh}>
          Refresh progress
        </button>
      </div>
      {!result && <p role="status">Loading service progress…</p>}
      {result?.error && <AuthNotice tone="error" message={result.error} />}
      <WorkFeedback operation={operation} refresh={refresh} />
      {work && (
        <>
          <p className="text-sm font-medium">{requestStatusLabel(work.status)}</p>
          {role === "staff" && work.status !== "closed" && (
            <ServiceNotificationForm
              requestId={request.id}
              version={work.version}
              onUpdated={refresh}
            />
          )}
          {[
            {
              id: "progress",
              priority: work.services?.some((service) => service.canStart && service.assigned)
                ? 0
                : 20,
              content: (
                <>
                  {work.services?.length ? (
                    <ServiceProgress
                      key={work.version}
                      work={work}
                      role={role}
                      estimate={published}
                      operation={operation}
                    />
                  ) : null}
                </>
              ),
            },
            {
              id: "plan",
              priority: 5,
              content: (
                <>
                  {role === "staff" && work.servicePlanEditable && work.services && (
                    <ServicePlan
                      key={`plan:${work.version}`}
                      services={work.services}
                      operation={operation}
                    />
                  )}
                </>
              ),
            },
            {
              id: "report-editor",
              priority: 0,
              content: (
                <>
                  {role === "technician" &&
                    work.status !== "closed" &&
                    work.assignments.map((assignment) => {
                      const assigned = work.services?.filter((service) =>
                        assignment.services.some((row) => row.id === service.id),
                      );
                      const completionReport = latest(assignment.id, "completion");
                      const completionAllowed = assigned
                        ? assigned.some((service) => service.canReport)
                        : [
                            "repair_in_progress",
                            "completion_review",
                            "completion_issue_reported",
                          ].includes(work.status);
                      const kind = completionAllowed ? "completion" : "inspection";
                      const report =
                        kind === "completion"
                          ? completionReport
                          : latest(assignment.id, "inspection");
                      const required = assigned?.filter((service) => service.inspectionRequired);
                      const inspectionAllowed =
                        [
                          "assigned",
                          "inspection_scheduled",
                          "inspection_review",
                          "ready_for_estimate",
                        ].includes(work.status) &&
                        (!required || required.length > 0) &&
                        report?.status !== "accepted";
                      return (completionAllowed || inspectionAllowed) &&
                        report?.status !== "submitted" ? (
                        <ReportEditor
                          key={`${assignment.id}:${kind}:${report?.id}:${report?.version}`}
                          work={work}
                          assignment={assignment}
                          kind={kind}
                          draft={report?.status === "draft" ? report : undefined}
                          operation={operation}
                        />
                      ) : null;
                    })}
                </>
              ),
            },
            {
              id: "reports",
              priority:
                work.status !== "closed" &&
                work.reports.some(
                  (report) =>
                    report.status === "submitted" &&
                    (report.canReview ??
                      latest(report.assignmentId, report.kind)?.id === report.id),
                )
                  ? 0
                  : 40,
              content: (
                <>
                  {role !== "customer" && work.reports.length > 0 && (
                    <div className="space-y-4">
                      <h3 className="text-lg">Reports</h3>
                      {[...work.reports]
                        .sort((a, b) => {
                          if (role !== "staff") return 0;
                          const actionable = (report: WorkReport) =>
                            work.status !== "closed" &&
                            report.status === "submitted" &&
                            (report.canReview ??
                              latest(report.assignmentId, report.kind)?.id === report.id);
                          return (
                            Number(actionable(b)) - Number(actionable(a)) ||
                            Date.parse(b.submittedAt ?? b.actualDate) -
                              Date.parse(a.submittedAt ?? a.actualDate) ||
                            b.revision - a.revision
                          );
                        })
                        .map((report) => (
                          <ReportCard
                            key={`${report.id}:${report.version}`}
                            report={report}
                            role={role}
                            reviewable={
                              work.status !== "closed" &&
                              report.status === "submitted" &&
                              (report.canReview ??
                                latest(report.assignmentId, report.kind)?.id === report.id)
                            }
                            operation={operation}
                          />
                        ))}
                    </div>
                  )}
                </>
              ),
            },
            {
              id: "completions",
              priority: 30,
              content: (
                <>
                  {(work.completions ?? []).map((completion) => (
                    <CompletionCard
                      key={`${completion.id}:${completion.version}:${work.version}`}
                      completion={completion}
                      operation={operation}
                      customer={role === "customer"}
                      closed={work.status === "closed"}
                    />
                  ))}
                </>
              ),
            },
            {
              id: "estimates",
              priority: [
                "awaiting_approval",
                "awaiting_parts",
                "ready_for_repair",
                "estimate_changes_requested",
              ].includes(work.status)
                ? 10
                : 50,
              content: (
                <>
                  {work.estimates.length > 0 && (
                    <div className="space-y-4">
                      <h3 className="text-lg">Estimates</h3>
                      {[...work.estimates]
                        .sort((a, b) => (role === "staff" ? b.revision - a.revision : 0))
                        .map((estimate) => (
                          <EstimateCard
                            key={`${estimate.id}:${estimate.version}:${work.version}`}
                            estimate={estimate}
                            work={work}
                            role={role}
                            operation={operation}
                          />
                        ))}
                    </div>
                  )}
                </>
              ),
            },
            {
              id: "estimate-editor",
              priority: 5,
              content: (
                <>
                  {role === "staff" && estimatesEditable && (
                    <>
                      {draft ||
                      !published ||
                      revising ||
                      work.status === "estimate_changes_requested" ? (
                        <EstimateEditor
                          key={`${draft?.id}:${draft?.version}:${published?.id}`}
                          draft={draft}
                          source={published}
                          services={work.services}
                          operation={operation}
                        />
                      ) : (
                        <button
                          disabled={operation.locked}
                          className="text-sm font-semibold text-brand underline"
                          onClick={() => setRevising(true)}
                        >
                          Create revised estimate
                        </button>
                      )}
                    </>
                  )}
                </>
              ),
            },
            {
              id: "payment",
              priority: work.status === "ready_to_close" ? 0 : 25,
              content: (
                <>
                  {(role === "staff" || role === "customer") &&
                    ["ready_to_close", "closed"].includes(work.status) && (
                      <PaymentCard
                        requestId={request.id}
                        version={work.version}
                        staff={role === "staff"}
                        onUpdated={refresh}
                      />
                    )}
                </>
              ),
            },
            {
              id: "messages",
              priority: 60,
              content: (
                <>
                  {role !== "customer" &&
                    work.assignments.map((assignment) => (
                      <AssignmentMessages
                        key={assignment.id}
                        id={assignment.id}
                        name={assignment.technicianName}
                        role={role}
                        closed={work.status === "closed"}
                      />
                    ))}
                </>
              ),
            },
          ]
            .sort((a, b) => (role === "staff" ? a.priority - b.priority : 0))
            .map((section) => (
              <Fragment key={section.id}>{section.content}</Fragment>
            ))}
        </>
      )}
    </section>
  );
}
