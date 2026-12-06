import { useState } from "react";
import { Link } from "react-router-dom";
import { parsePhoneNumberFromString } from "libphonenumber-js/max";
import { useCustomerResource } from "./useCustomerResource";
import { CustomerLoadState } from "./CustomerLoadState";
import { CustomerAvatar } from "./CustomerAvatar";
import { CustomerEstimateStatus } from "./CustomerEstimateStatus";
import { Icon } from "@/components/common/Icon";
import type { Assignment } from "@/types/assignments";
import type { CustomerCompletion, WorkEstimate } from "@/types/work";
import { money } from "@/types/work";
import { inspectionDateLabel } from "@/utils/inspectionDate";
import { visitColor, visitState } from "@/utils/customerCalendar";

function formatPhone(phone: string | null | undefined) {
  if (!phone) return null;
  const parsed = parsePhoneNumberFromString(phone);
  return parsed ? parsed.formatInternational() : phone;
}

type EstimateLine = {
  id?: string;
  description: string;
  quantity: number;
  unitCents: number;
};

type EstimatePart = {
  id: string;
  description: string;
  quantity: number;
  ready: boolean;
};

type FullEstimate = {
  id: string;
  revision: number;
  version: number;
  status: string;
  scope: string;
  notes?: string | null;
  currency?: string;
  totalCents: number;
  sentAt?: string | null;
  decidedAt?: string | null;
  decisionNote?: string | null;
  createdAt?: string;
  items?: EstimateLine[];
  parts?: EstimatePart[];
};

type FullVisit = {
  id: string;
  status: string;
  assignmentStatus?: string;
  requestStatus?: string;
  inspectionDate: string;
  technicianName: string;
  technicianPhone?: string | null;
  technicianSecondaryPhone?: string | null;
  technicianEmail?: string | null;
  avatarUrl?: string | null;
  reportStatus?: string | null;
  reportKind?: string | null;
  services?: string[];
  streetAddress?: string;
  city?: string;
  stateCode?: string;
  postalCode?: string;
};

type Data = {
  preferredTiming?: "soon" | "this_week" | "planning" | null;
  description?: string;
  streetAddress?: string;
  city?: string;
  stateCode?: string;
  postalCode?: string;
  latitude?: number;
  longitude?: number;
  attachments?: { id: string; filename: string; kind: string; contentUrl: string }[];
  assignments?: Assignment[];
  estimates?: FullEstimate[];
  visits?: FullVisit[];
  completions?: CustomerCompletion[];
  hasMore?: boolean;
};
export function CustomerRequestSection({
  requestId,
  kind,
  version = 0,
  excludeEstimateId,
}: {
  requestId: string;
  kind: string;
  version?: number;
  excludeEstimateId?: string;
}) {
  const [page, setPage] = useState(1);
  const resource = useCustomerResource<Data>(
    `/customer/requests/${requestId}/sections/${kind}?page=${page}`,
    version,
  );
  const data = resource.data;
  const visibleEstimates = data?.estimates?.filter((estimate) => estimate.id !== excludeEstimateId);
  if (!data)
    return (
      <CustomerLoadState
        error={resource.error}
        retry={resource.reload}
        label="Loading this section…"
      />
    );
  return (
    <div className="space-y-4 text-sm">
      {kind === "details" && (
        <>
          <p className="whitespace-pre-wrap break-words">{data.description}</p>
          <div>
            <h3 className="font-semibold">Requested timing</h3>
            <p className="mt-1">
              {data.preferredTiming === "soon"
                ? "As soon as possible"
                : data.preferredTiming === "this_week"
                  ? "This week"
                  : data.preferredTiming === "planning"
                    ? "Planning ahead"
                    : "No preference"}
            </p>
          </div>
          <div className="rounded-lg bg-slate-50 p-4">
            <h3 className="font-semibold">Service address</h3>
            <p className="mt-1">
              {data.streetAddress}
              <br />
              {data.city}, {data.stateCode} {data.postalCode}
            </p>
            <a
              className="mt-3 inline-flex font-semibold text-brand underline"
              href={`https://www.openstreetmap.org/?mlat=${data.latitude}&mlon=${data.longitude}#map=17/${data.latitude}/${data.longitude}`}
              target="_blank"
              rel="noreferrer"
            >
              View location on map
            </a>
          </div>
        </>
      )}
      {data.attachments && (
        <>
          {!data.attachments.length && <p>No photos or videos were uploaded.</p>}
          <div className="grid gap-4 sm:grid-cols-2">
            {data.attachments.map((file) => (
              <figure key={file.id} className="overflow-hidden rounded-lg border border-line">
                {file.kind === "image" ? (
                  <img
                    src={file.contentUrl}
                    alt={file.filename}
                    loading="lazy"
                    className="h-48 w-full bg-slate-50 object-contain"
                  />
                ) : (
                  <video
                    src={file.contentUrl}
                    controls
                    preload="none"
                    aria-label={file.filename}
                    className="h-48 w-full bg-navy"
                  />
                )}
                <figcaption className="break-words p-3">
                  <a
                    href={file.contentUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="text-brand underline"
                  >
                    {file.filename}
                  </a>
                </figcaption>
              </figure>
            ))}
          </div>
        </>
      )}
      {data.assignments && (
        <>
          {!data.assignments.length && (
            <p className="text-muted">Your technician has not been assigned yet.</p>
          )}
          <div className="grid gap-4 sm:grid-cols-2">
            {data.assignments.map((group) => {
              const tech = group.technician;
              const activeServices = group.services
                .filter((item) => !item.releasedAt)
                .map((item) => item.categoryName);
              return (
                <div
                  key={group.id}
                  className="flex flex-col justify-between rounded-xl border border-line bg-white p-4 shadow-xs"
                >
                  <div>
                    <div className="flex items-start gap-3">
                      <CustomerAvatar name={tech.fullName} url={tech.avatarUrl} />
                      <div className="min-w-0 flex-1">
                        <strong className="block truncate text-base font-semibold text-navy">
                          {tech.fullName}
                        </strong>
                        <p className="mt-0.5 text-xs text-muted">
                          {activeServices.join(" · ") || "Assigned technician"}
                        </p>
                      </div>
                    </div>

                    <div className="mt-4 space-y-2 border-t border-line pt-3 text-xs">
                      {tech.phone && (
                        <div className="flex items-center gap-2">
                          <Icon name="phone" className="size-3.5 shrink-0 text-brand" />
                          <span className="text-muted">Primary:</span>
                          <a
                            href={`tel:${tech.phone}`}
                            className="font-medium text-navy hover:text-brand hover:underline"
                          >
                            {formatPhone(tech.phone)}
                          </a>
                        </div>
                      )}
                      {tech.secondaryPhone && (
                        <div className="flex items-center gap-2">
                          <Icon name="phone" className="size-3.5 shrink-0 text-slate-400" />
                          <span className="text-muted">Secondary:</span>
                          <a
                            href={`tel:${tech.secondaryPhone}`}
                            className="font-medium text-navy hover:text-brand hover:underline"
                          >
                            {formatPhone(tech.secondaryPhone)}
                          </a>
                        </div>
                      )}
                      {tech.email && (
                        <div className="flex items-center gap-2">
                          <Icon name="mail" className="size-3.5 shrink-0 text-brand" />
                          <span className="text-muted">Email:</span>
                          <a
                            href={`mailto:${tech.email}`}
                            className="truncate font-medium text-navy hover:text-brand hover:underline"
                          >
                            {tech.email}
                          </a>
                        </div>
                      )}
                      {!tech.phone && !tech.email && (
                        <p className="text-xs text-muted">Direct contact details via office.</p>
                      )}
                    </div>
                  </div>

                  {(tech.phone || tech.email) && (
                    <div className="mt-4 flex flex-wrap gap-2 border-t border-line pt-3">
                      {tech.phone && (
                        <a
                          href={`tel:${tech.phone}`}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-slate-50 px-3 py-1.5 text-xs font-semibold text-navy hover:bg-slate-100"
                        >
                          <Icon name="phone" className="size-3 text-brand" />
                          Call
                        </a>
                      )}
                      {tech.email && (
                        <a
                          href={`mailto:${tech.email}`}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-slate-50 px-3 py-1.5 text-xs font-semibold text-navy hover:bg-slate-100"
                        >
                          <Icon name="mail" className="size-3 text-brand" />
                          Email
                        </a>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </>
      )}
      {visibleEstimates && (
        <>
          {!visibleEstimates.length && (
            <p className="text-muted">
              {excludeEstimateId
                ? "There are no other estimate versions."
                : "Your estimate is not ready yet."}
            </p>
          )}
          <div className="space-y-6">
            {visibleEstimates.map((estimate) => (
              <article
                key={estimate.id}
                className="overflow-hidden rounded-2xl border border-line bg-white shadow-xs"
              >
                {/* Header */}
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line bg-slate-50/70 p-5 sm:px-6">
                  <div>
                    <span className="text-xs font-semibold tracking-wider text-muted uppercase">
                      Service Estimate
                    </span>
                    <h3 className="mt-1 text-xl font-bold text-navy">
                      Version {estimate.revision}
                    </h3>
                  </div>
                  <div className="flex items-center gap-4">
                    {estimate.status && <CustomerEstimateStatus status={estimate.status} />}
                    <div className="text-right">
                      <span className="block text-[10px] font-medium tracking-wider text-muted uppercase">
                        Total estimate
                      </span>
                      <strong className="text-lg font-bold tabular-nums text-navy">
                        {money(estimate.totalCents ?? 0)}
                      </strong>
                    </div>
                  </div>
                </div>

                <div className="space-y-5 p-5 sm:p-6">
                  {/* Scope of Work */}
                  <div>
                    <h4 className="text-xs font-semibold tracking-wider text-muted uppercase">
                      Scope of Work
                    </h4>
                    <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-slate-700">
                      {estimate.scope || "Repair and maintenance services as assessed."}
                    </p>
                  </div>

                  {/* Pricing / Line Items Table */}
                  {estimate.items && estimate.items.length > 0 && (
                    <div>
                      <h4 className="mb-2 text-xs font-semibold tracking-wider text-muted uppercase">
                        Itemized Pricing & Labor
                      </h4>
                      <div className="overflow-x-auto rounded-xl border border-line">
                        <table className="w-full min-w-[460px] text-left text-sm">
                          <thead className="border-b border-line bg-slate-50 text-xs font-semibold text-slate-500">
                            <tr>
                              <th scope="col" className="px-4 py-3">
                                Service / Labor description
                              </th>
                              <th scope="col" className="px-3 py-3 text-center">
                                Qty
                              </th>
                              <th scope="col" className="px-4 py-3 text-right">
                                Unit price
                              </th>
                              <th scope="col" className="px-4 py-3 text-right">
                                Total
                              </th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-line">
                            {estimate.items.map((item, index) => (
                              <tr key={index} className="hover:bg-slate-50/60">
                                <td className="px-4 py-3 text-slate-800">{item.description}</td>
                                <td className="px-3 py-3 text-center tabular-nums text-slate-600">
                                  {item.quantity}
                                </td>
                                <td className="px-4 py-3 text-right tabular-nums text-slate-600">
                                  {money(item.unitCents)}
                                </td>
                                <td className="px-4 py-3 text-right font-semibold tabular-nums text-navy">
                                  {money(item.quantity * item.unitCents)}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                          <tfoot className="border-t-2 border-line bg-slate-50/80 font-semibold">
                            <tr>
                              <td
                                colSpan={3}
                                className="px-4 py-3 text-right text-xs tracking-wider text-muted uppercase"
                              >
                                Estimated Total:
                              </td>
                              <td className="px-4 py-3 text-right text-base font-bold tabular-nums text-navy">
                                {money(estimate.totalCents ?? 0)}
                              </td>
                            </tr>
                          </tfoot>
                        </table>
                      </div>
                    </div>
                  )}

                  {/* Required Parts List */}
                  {estimate.parts && estimate.parts.length > 0 && (
                    <div className="rounded-xl border border-line bg-slate-50/60 p-4">
                      <div className="flex items-center gap-2">
                        <Icon name="tool" className="size-4 text-brand" />
                        <h4 className="text-xs font-semibold tracking-wider text-navy uppercase">
                          Required Replacement Parts (Client Purchases Independently)
                        </h4>
                      </div>
                      <p className="mt-1 text-xs text-muted">
                        Please purchase the following replacement parts. The technician will install
                        them during the repair.
                      </p>
                      <ul className="mt-3 divide-y divide-line/60 rounded-lg border border-line bg-white">
                        {estimate.parts.map((part) => (
                          <li
                            key={part.id}
                            className="flex items-center justify-between gap-3 px-4 py-2.5 text-xs"
                          >
                            <span className="font-medium text-slate-800">{part.description}</span>
                            <div className="flex items-center gap-3">
                              <span className="text-slate-500">Qty: {part.quantity}</span>
                              <span
                                className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold ${
                                  part.ready
                                    ? "border-green-200 bg-green-50 text-green-800"
                                    : "border-amber-200 bg-amber-50 text-amber-800"
                                }`}
                              >
                                <Icon name={part.ready ? "check" : "clock"} className="size-3" />
                                {part.ready ? "Confirmed ready" : "To be purchased"}
                              </span>
                            </div>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {/* Notes / Decision metadata */}
                  {(estimate.sentAt ||
                    estimate.decidedAt ||
                    estimate.decisionNote ||
                    estimate.notes) && (
                    <div className="space-y-1.5 border-t border-line/60 pt-3 text-xs text-muted">
                      {estimate.sentAt && (
                        <p>
                          Sent for review:{" "}
                          <span className="font-medium text-slate-700">
                            {new Intl.DateTimeFormat("en-US", {
                              dateStyle: "medium",
                              timeStyle: "short",
                              timeZone: "America/Chicago",
                            }).format(new Date(estimate.sentAt))}{" "}
                            CT
                          </span>
                        </p>
                      )}
                      {estimate.decidedAt && (
                        <p>
                          Customer decision recorded:{" "}
                          <span className="font-medium text-slate-700">
                            {new Intl.DateTimeFormat("en-US", {
                              dateStyle: "medium",
                              timeStyle: "short",
                              timeZone: "America/Chicago",
                            }).format(new Date(estimate.decidedAt))}{" "}
                            CT
                          </span>
                        </p>
                      )}
                      {estimate.decisionNote && (
                        <p className="rounded-lg bg-slate-100 p-2 text-slate-800">
                          <strong>Your note:</strong> {estimate.decisionNote}
                        </p>
                      )}
                      {estimate.notes && (
                        <p className="rounded-lg bg-blue-50/70 p-2 text-blue-950">
                          <strong>Staff notes:</strong> {estimate.notes}
                        </p>
                      )}
                    </div>
                  )}
                </div>
              </article>
            ))}
          </div>
        </>
      )}
      {data.visits && (
        <>
          {!data.visits.length && <p className="text-muted">No visits have been scheduled yet.</p>}
          <div className="space-y-6">
            {data.visits.map((visit) => {
              const state = visitState(visit);
              const weekday = new Intl.DateTimeFormat("en-US", {
                weekday: "long",
                timeZone: "UTC",
              }).format(new Date(`${visit.inspectionDate}T12:00:00Z`));
              return (
                <article
                  key={visit.id}
                  className="overflow-hidden rounded-2xl border border-line bg-white shadow-xs"
                >
                  {/* Top Bar with Date and Status */}
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line bg-slate-50/70 p-5 sm:px-6">
                    <div className="flex items-center gap-3">
                      <span className="flex size-11 shrink-0 items-center justify-center rounded-xl border border-line bg-white text-brand shadow-2xs">
                        <Icon name="calendar" className="size-5" />
                      </span>
                      <div>
                        <span className="text-xs font-semibold tracking-wider text-muted uppercase">
                          {state === "Visit completed"
                            ? "Completed Visit"
                            : state === "Cancelled"
                              ? "Cancelled Visit"
                              : "Service Appointment"}
                        </span>
                        <h3 className="text-lg font-bold text-navy sm:text-xl">
                          {inspectionDateLabel(visit.inspectionDate)} · {weekday}
                        </h3>
                      </div>
                    </div>
                    <span
                      className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold ${visitColor(state)}`}
                    >
                      <span className="size-1.5 shrink-0 rounded-full bg-current" />
                      {state}
                    </span>
                  </div>

                  <div className="space-y-5 p-5 sm:p-6">
                    {/* Services for this visit */}
                    {visit.services && visit.services.length > 0 && (
                      <div>
                        <h4 className="text-xs font-semibold tracking-wider text-muted uppercase">
                          Services Covered in this Visit
                        </h4>
                        <div className="mt-2 flex flex-wrap gap-2">
                          {visit.services.map((name) => (
                            <span
                              key={name}
                              className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-slate-50 px-3 py-1.5 text-xs font-medium text-navy"
                            >
                              <Icon name="tool" className="size-3.5 text-brand" />
                              {name}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Assigned Technician Contact Card */}
                    <div className="rounded-xl border border-line bg-slate-50/60 p-4">
                      <div className="flex items-start gap-3">
                        <CustomerAvatar name={visit.technicianName} url={visit.avatarUrl ?? null} />
                        <div className="min-w-0 flex-1">
                          <span className="text-[11px] font-semibold tracking-wider text-muted uppercase">
                            Assigned Technician
                          </span>
                          <strong className="block text-base font-bold text-navy">
                            {visit.technicianName}
                          </strong>
                        </div>
                      </div>

                      <div className="mt-4 grid gap-2.5 border-t border-line/60 pt-3 text-xs sm:grid-cols-2">
                        {visit.technicianPhone && (
                          <div className="flex items-center gap-2">
                            <Icon name="phone" className="size-3.5 shrink-0 text-brand" />
                            <span className="text-muted">Primary:</span>
                            <a
                              href={`tel:${visit.technicianPhone}`}
                              className="font-semibold text-navy hover:text-brand hover:underline"
                            >
                              {formatPhone(visit.technicianPhone)}
                            </a>
                          </div>
                        )}
                        {visit.technicianSecondaryPhone && (
                          <div className="flex items-center gap-2">
                            <Icon name="phone" className="size-3.5 shrink-0 text-slate-400" />
                            <span className="text-muted">Secondary:</span>
                            <a
                              href={`tel:${visit.technicianSecondaryPhone}`}
                              className="font-semibold text-navy hover:text-brand hover:underline"
                            >
                              {formatPhone(visit.technicianSecondaryPhone)}
                            </a>
                          </div>
                        )}
                        {visit.technicianEmail && (
                          <div className="flex items-center gap-2 sm:col-span-2">
                            <Icon name="mail" className="size-3.5 shrink-0 text-brand" />
                            <span className="text-muted">Email:</span>
                            <a
                              href={`mailto:${visit.technicianEmail}`}
                              className="truncate font-semibold text-navy hover:text-brand hover:underline"
                            >
                              {visit.technicianEmail}
                            </a>
                          </div>
                        )}
                      </div>

                      {(visit.technicianPhone || visit.technicianEmail) && (
                        <div className="mt-3 flex flex-wrap gap-2 border-t border-line/60 pt-3">
                          {visit.technicianPhone && (
                            <a
                              href={`tel:${visit.technicianPhone}`}
                              className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-white px-3 py-1.5 text-xs font-semibold text-navy hover:bg-slate-100"
                            >
                              <Icon name="phone" className="size-3 text-brand" />
                              Call technician
                            </a>
                          )}
                          {visit.technicianEmail && (
                            <a
                              href={`mailto:${visit.technicianEmail}`}
                              className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-white px-3 py-1.5 text-xs font-semibold text-navy hover:bg-slate-100"
                            >
                              <Icon name="mail" className="size-3 text-brand" />
                              Email technician
                            </a>
                          )}
                        </div>
                      )}
                    </div>

                    {/* Property / Service Location */}
                    {visit.streetAddress && (
                      <div className="rounded-xl border border-line bg-slate-50/40 p-4 text-xs">
                        <div className="flex items-center gap-1.5 font-semibold text-navy">
                          <Icon name="home" className="size-3.5 text-brand" />
                          <span>Service Location</span>
                        </div>
                        <p className="mt-1 text-slate-600">
                          {visit.streetAddress}, {visit.city}, {visit.stateCode} {visit.postalCode}
                        </p>
                      </div>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        </>
      )}
      {data.completions && (
        <>
          {!data.completions.length && (
            <p>A completion summary will appear after our team has reviewed the work.</p>
          )}
          {data.completions.map((completion) => (
            <article key={completion.id} className="rounded-lg border border-line p-4">
              <h3 className="font-semibold">
                {completion.services.map((service) => service.name).join(" · ")}
              </h3>
              <p className="mt-2 whitespace-pre-wrap">{completion.summary}</p>
              <ul className="mt-3 space-y-1 text-xs">
                {completion.services.map((service) => (
                  <li key={service.id}>
                    {service.name}:{" "}
                    {service.decision === "confirmed"
                      ? "You confirmed completion"
                      : service.decision === "issue_reported"
                        ? "You reported an issue"
                        : "Awaiting your confirmation"}
                  </li>
                ))}
              </ul>
              {completion.attachments.map((file) => (
                <a
                  key={file.id}
                  href={file.contentUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="mt-3 block text-brand underline"
                >
                  {file.filename}
                </a>
              ))}
            </article>
          ))}
        </>
      )}
      {(kind === "estimates" || kind === "visits") && (page > 1 || data.hasMore) && (
        <div className="flex justify-between border-t border-line pt-4">
          <button
            disabled={page === 1}
            onClick={() => setPage((value) => value - 1)}
            className="underline disabled:opacity-40"
          >
            Previous
          </button>
          <button
            disabled={!data.hasMore}
            onClick={() => setPage((value) => value + 1)}
            className="underline disabled:opacity-40"
          >
            Next
          </button>
        </div>
      )}
    </div>
  );
}
