import { Fragment, useContext, useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { api, errorMessage, type Role } from "@/services/auth";
import type { SavedRequest, RequestPriority } from "@/types/requests";
import { DashboardSessionContext } from "./dashboardSessionContext";
import { DashboardHeader } from "./DashboardHeader";
import { AuthNotice } from "@/components/auth/AuthNotice";
import { StatusBadge } from "./StatusBadge";
import { PriorityBadge } from "./LiveRequestList";
import { requestStatusLabel, requestEventLabel } from "@/utils/requestLabels";
import { LiveAssignmentPanel } from "./LiveAssignmentPanel";
import { LiveWorkflowPanel } from "@/components/work/LiveWorkflowPanel";
import { Icon } from "@/components/common/Icon";
import { RequestContacts } from "@/components/staff/RequestContacts";
import { UserAvatar } from "./UserAvatar";
import { ServiceTimeline } from "@/components/common/ServiceTimeline";

const date = (value: string) =>
  new Intl.DateTimeFormat("en-US", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "America/Chicago",
  }).format(new Date(value)) + " CT";
function Evidence({ files }: { files: SavedRequest["attachments"] }) {
  if (!files.length) return null;
  return (
    <div className="mt-5 grid gap-3 sm:grid-cols-2 2xl:grid-cols-3">
      {files.map((file) => (
        <figure key={file.id} className="overflow-hidden rounded-lg border border-line">
          {file.kind === "image" ? (
            <img
              loading="lazy"
              src={file.contentUrl}
              alt={file.filename}
              width={640}
              height={416}
              className="h-40 w-full bg-slate-50 object-contain"
            />
          ) : (
            <video
              src={file.contentUrl}
              controls
              preload="metadata"
              aria-label={file.filename}
              className="h-40 w-full bg-navy object-contain"
            />
          )}
          <figcaption className="break-words p-3 text-xs">
            <a
              href={file.contentUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="font-medium text-brand underline"
            >
              {file.filename}
            </a>
          </figcaption>
        </figure>
      ))}
    </div>
  );
}
export function LiveRequestDetail({ id, role }: { id: string; role: Role }) {
  const context = useContext(DashboardSessionContext),
    location = useLocation();
  const [result, setResult] = useState<{ request?: SavedRequest; error?: string } | null>(null);
  const [retry, setRetry] = useState(0),
    [busy, setBusy] = useState(false),
    [notice, setNotice] = useState("");
  const [priority, setPriority] = useState<RequestPriority | "">("");
  useEffect(() => {
    let active = true;
    api<{ request: SavedRequest }>(
      role === "technician" ? `/technician/jobs/${id}` : `/${role}/requests/${id}`,
    )
      .then((data) => {
        if (!data.request?.items) throw new Error("The request details could not be loaded.");
        if (active) setResult({ request: data.request });
      })
      .catch((error) => {
        if (active) setResult({ error: errorMessage(error) });
      });
    return () => {
      active = false;
    };
  }, [id, role, retry, location.key]);
  async function review(event: React.FormEvent) {
    event.preventDefault();
    if (!result?.request || !context || busy) return;
    setBusy(true);
    setNotice("");
    try {
      const data = await api<{ request: SavedRequest; message: string }>(
        `/staff/requests/${id}/start-review`,
        {
          body: {
            expectedVersion: result.request.version,
            priority: priority || result.request.priority,
          },
          csrfToken: context.session.csrfToken,
        },
      );
      setResult({ request: data.request });
      setNotice(data.message);
    } catch (error) {
      setResult((previous) => ({ ...previous, error: errorMessage(error) }));
    } finally {
      setBusy(false);
    }
  }
  const request = result?.request;
  const staffView = role === "staff";
  const serviceStarted =
    !!request &&
    (request.items.some((item) => !!item.workStartedAt) ||
      [
        "repair_in_progress",
        "completion_review",
        "awaiting_customer_confirmation",
        "completion_issue_reported",
        "ready_to_close",
        "closed",
      ].includes(request.status));
  const assignmentNeeded =
    !!request &&
    [
      "under_review",
      "assigned",
      "inspection_scheduled",
      "awaiting_parts",
      "ready_for_repair",
    ].includes(request.status) &&
    request.items.some(
      (item) =>
        (request.status !== "under_review" || item.inspectionRequired === true) &&
        !item.workStartedAt &&
        !(request.assignments ?? []).some(
          (assignment) =>
            assignment.status === "active" &&
            assignment.services.some((service) => service.id === item.id && !service.releasedAt) &&
            assignment.appointments.some((visit) => visit.status === "scheduled"),
        ),
    );
  return (
    <>
      <Link
        to={`/${role}/${role === "technician" ? "jobs" : "requests"}`}
        className="mb-5 inline-flex text-sm font-medium text-brand"
      >
        {role === "technician" ? "← Back to assigned jobs" : "← Back to requests"}
      </Link>
      {!result && <p role="status">Loading request details…</p>}
      {result?.error && (
        <AuthNotice tone="error" message={result.error} className="mb-6">
          <button
            type="button"
            onClick={() => {
              setResult((previous) => (previous?.request ? { request: previous.request } : null));
              setPriority("");
              setRetry((value) => value + 1);
            }}
            className="font-medium underline"
          >
            Refresh request
          </button>
        </AuthNotice>
      )}
      {request && (
        <>
          <DashboardHeader
            title={
              role === "technician"
                ? request.items.map((item) => item.categoryName).join(" & ")
                : request.reference
            }
            description={`${role === "technician" ? `${request.reference} · ` : ""}${request.items.length} ${request.items.length === 1 ? "service" : "services"} · ${request.city}`}
          >
            <div className="flex flex-wrap gap-2">
              <StatusBadge status={requestStatusLabel(request.status)} />
              <PriorityBadge priority={request.priority} />
            </div>
          </DashboardHeader>
          {(notice || location.state?.submittedReference === request.reference) && (
            <AuthNotice
              tone="success"
              message={notice || `Request ${request.reference} submitted successfully.`}
              className="mb-6"
            />
          )}
          <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_350px]">
            <div className="min-w-0 space-y-6">
              {role === "staff" && request.status === "submitted" && (
                <form
                  onSubmit={review}
                  className="space-y-4 rounded-xl border border-line bg-white p-6"
                >
                  <h2 className="text-lg">Review request</h2>
                  <label className="block text-sm font-medium">
                    Priority
                    <select
                      value={priority || request.priority}
                      disabled={busy}
                      onChange={(event) => setPriority(event.target.value as RequestPriority)}
                      className="mt-2 h-11 w-full rounded border border-line bg-white px-3"
                    >
                      <option value="low">Low</option>
                      <option value="normal">Normal</option>
                      <option value="high">High</option>
                    </select>
                  </label>
                  <button
                    disabled={busy}
                    className="rounded-lg bg-brand px-4 py-3 text-sm font-semibold text-white disabled:opacity-60"
                  >
                    {busy ? "Starting review…" : "Start review"}
                  </button>
                </form>
              )}
              {[
                {
                  id: "details",
                  priority: staffView ? (request.status === "submitted" ? 0 : 40) : 0,
                  content: (
                    <section className="rounded-xl border border-line bg-white p-6 sm:p-8">
                      <h2 className="text-xl">
                        {role === "technician" ? "Service request" : "Request details"}
                      </h2>
                      <ul
                        aria-label="Requested service types"
                        className="mt-4 flex flex-wrap gap-2"
                      >
                        {request.items.map((item) => (
                          <li
                            key={item.id}
                            className="rounded border border-line px-3 py-1.5 text-sm"
                          >
                            {item.categoryName}
                          </li>
                        ))}
                      </ul>
                      <p className="mt-5 max-w-prose whitespace-pre-wrap break-words text-base leading-relaxed">
                        {request.description}
                      </p>
                      {(!staffView || !serviceStarted) && <Evidence files={request.attachments} />}
                    </section>
                  ),
                },
                {
                  id: "assignments",
                  priority: staffView ? (assignmentNeeded ? 5 : 30) : 1,
                  content: (!staffView ||
                    !["closed", "ready_to_close"].includes(request.status)) && (
                    <LiveAssignmentPanel
                      request={request}
                      role={role}
                      onUpdated={(request) => setResult({ request })}
                      onRefresh={() => setRetry((value) => value + 1)}
                    />
                  ),
                },
                {
                  id: "workflow",
                  priority: staffView ? 10 : 2,
                  content: (
                    <LiveWorkflowPanel
                      request={request}
                      role={role}
                      onUpdated={(request) => setResult({ request })}
                      onRefresh={() => setRetry((value) => value + 1)}
                    />
                  ),
                },
              ]
                .sort((a, b) => a.priority - b.priority)
                .map((section) => (
                  <Fragment key={section.id}>{section.content}</Fragment>
                ))}
              {staffView && serviceStarted && request.attachments.length > 0 && (
                <section className="rounded-xl border border-line bg-white p-6 sm:p-8">
                  <h2 className="text-xl">Request photos and videos</h2>
                  <p className="mt-2 text-sm text-muted">
                    Original attachments submitted with this request.
                  </p>
                  <Evidence files={request.attachments} />
                </section>
              )}
            </div>
            <aside className="space-y-6">
              {role === "technician" && (
                <section className="rounded-xl border border-line bg-white p-5">
                  <h2 className="text-lg">Service timeline</h2>
                  <p className="mt-1 mb-5 text-xs text-muted">
                    Newest updates first · Central Time
                  </p>
                  <ServiceTimeline
                    entries={request.events.map((event) => ({
                      id: event.id,
                      title: requestEventLabel(event.type),
                      createdAt: event.createdAt,
                    }))}
                  />
                  {!request.events.length && (
                    <p className="text-sm">No updates have been recorded yet.</p>
                  )}
                </section>
              )}
              <section className="rounded-xl border border-line bg-white p-6">
                <h2 className="flex items-center gap-2 text-lg">
                  <Icon name="pin" className="size-5 text-brand" />
                  Service location
                </h2>
                <p className="mt-3 text-sm">
                  {request.streetAddress}
                  <br />
                  {request.city}, {request.stateCode} {request.postalCode}
                </p>
                <a
                  className="mt-4 inline-flex text-sm font-semibold text-brand underline"
                  href={`https://www.openstreetmap.org/?mlat=${request.location.latitude}&mlon=${request.location.longitude}#map=18/${request.location.latitude}/${request.location.longitude}`}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  View property pin
                </a>
                <dl className="mt-5 space-y-3 text-sm">
                  <div>
                    <dt className="text-xs text-muted">Preferred timing</dt>
                    <dd className="mt-1">
                      {request.preferredTiming
                        ? {
                            soon: "As soon as available",
                            this_week: "This week",
                            planning: "Planning ahead",
                          }[request.preferredTiming]
                        : "No preference"}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-muted">Submitted</dt>
                    <dd className="mt-1">{date(request.createdAt)}</dd>
                  </div>
                </dl>
              </section>
              {staffView && <RequestContacts request={request} />}
              {!staffView && request.customer && (
                <section className="rounded-xl border border-line bg-white p-6">
                  <h2 className="flex items-center gap-2 text-lg">
                    <Icon name="user" className="size-5 text-brand" />
                    Customer contact
                  </h2>
                  <p className="mt-3 text-sm">{request.customer.fullName}</p>
                  {request.customer.email && (
                    <a
                      href={`mailto:${request.customer.email}`}
                      className="mt-2 block break-words text-sm text-brand underline"
                    >
                      {request.customer.email}
                    </a>
                  )}
                  {request.customer.phone && (
                    <a
                      href={`tel:${request.customer.phone}`}
                      className="mt-2 block text-sm text-brand underline"
                    >
                      {request.customer.phone}
                    </a>
                  )}
                  {request.customer.secondaryPhone && (
                    <div className="mt-3">
                      <p className="text-xs">Secondary phone</p>
                      <a
                        href={`tel:${request.customer.secondaryPhone}`}
                        className="mt-1 block text-sm text-brand underline"
                      >
                        {request.customer.secondaryPhone}
                      </a>
                    </div>
                  )}
                </section>
              )}
              {role !== "technician" && (
                <section className="rounded-xl border border-line bg-white p-6">
                  <h2 className="text-lg">{staffView ? "Service timeline" : "Timeline"}</h2>
                  {staffView ? (
                    <>
                      <p className="mt-1 mb-5 text-xs text-muted">
                        Newest updates first · Central Time
                      </p>
                      <ServiceTimeline
                        entries={[...request.events].reverse().map((event) => ({
                          id: event.id,
                          title: requestEventLabel(event.type),
                          createdAt: event.createdAt,
                          actor: event.actorName,
                          avatar: event.actorName && (
                            <UserAvatar name={event.actorName} url={event.actorAvatarUrl} small />
                          ),
                        }))}
                      />
                      {!request.events.length && (
                        <p className="text-sm text-muted">No updates have been recorded yet.</p>
                      )}
                    </>
                  ) : (
                    <ol className="mt-4 space-y-4">
                      {request.events.map((event) => (
                        <li key={event.id} className="border-l-2 border-line pl-3">
                          <strong className="block text-sm font-medium">
                            {requestEventLabel(event.type)}
                          </strong>
                          <p className="mt-1 text-xs">{date(event.createdAt)}</p>
                        </li>
                      ))}
                    </ol>
                  )}
                </section>
              )}
            </aside>
          </div>
        </>
      )}
    </>
  );
}
