import { useState } from "react";
import { Link } from "react-router-dom";
import { Icon } from "@/components/common/Icon";
import { requestStages } from "@/config/dashboard";
import type { WorkspaceProps, ServiceRecord } from "@/types/dashboard";
import { StatusBadge } from "./StatusBadge";
import { RequestActions } from "./RequestActions";
import { formatMoney } from "@/utils/formatMoney";
import { DashboardHeader } from "./DashboardHeader";

const progress = {
  "Under review": 1,
  "Inspection scheduled": 3,
  "Awaiting approval": 5,
  "Waiting for parts": 6,
  "Repair scheduled": 7,
  "Awaiting verification": 8,
  Closed: 9,
};
export function RequestDetail({
  user,
  basePath,
  data,
  record,
}: WorkspaceProps & { record: ServiceRecord }) {
  const [tab, setTab] = useState("Overview");
  const tabs = ["Overview", "Inspection", "Estimate", "Completion"];
  const staff = ["staff", "admin"].includes(user.role);
  return (
    <>
      <Link
        to={`${basePath}/${user.role === "technician" ? "jobs" : "requests"}`}
        className="mb-5 inline-flex items-center gap-2 text-sm text-muted"
      >
        <Icon name="arrow" className="size-4 rotate-180" />
        Back to {user.role === "technician" ? "assigned jobs" : "requests"}
      </Link>
      <DashboardHeader
        title={record.title}
        description={`${record.id} · ${record.category} · ${record.address}, ${record.city}`}
      >
        <StatusBadge status={record.status} />
      </DashboardHeader>
      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_300px]">
        <div className="min-w-0 space-y-6">
          <section className="overflow-hidden rounded-xl border border-line bg-white">
            <div
              role="group"
              aria-label="Request sections"
              className="flex overflow-x-auto border-b border-line px-4"
            >
              {tabs.map((item) => (
                <button
                  type="button"
                  key={item}
                  aria-pressed={tab === item}
                  onClick={() => setTab(item)}
                  className={`shrink-0 border-b-2 px-4 py-4 text-sm ${tab === item ? "border-brand font-medium text-brand" : "border-transparent text-muted hover:text-navy"}`}
                >
                  {item}
                </button>
              ))}
            </div>
            <div className="p-6 sm:p-8">
              {tab === "Overview" && (
                <>
                  <h2 className="text-lg">What needs attention</h2>
                  <p className="mt-3 text-sm">{record.description}</p>
                  <dl className="mt-7 grid gap-6 border-t border-line pt-6 sm:grid-cols-2">
                    {[
                      ["Customer", record.customer],
                      ["Assigned technician", record.technician ?? "Not assigned"],
                      ["Service location", `${record.address}, ${record.city}`],
                      [
                        "Requested",
                        new Intl.DateTimeFormat("en-US", {
                          dateStyle: "medium",
                          timeZone: "America/Chicago",
                        }).format(new Date(record.createdAt)),
                      ],
                    ].map(([label, value]) => (
                      <div key={label}>
                        <dt className="text-xs text-muted">{label}</dt>
                        <dd className="mt-1.5 text-sm font-medium">{value}</dd>
                      </div>
                    ))}
                  </dl>
                  <h3 className="mt-7 border-t border-line pt-6 text-base">Attachments</h3>
                  <p className="mt-2 text-sm">No attachments to display.</p>
                  {staff && (
                    <div className="mt-6 rounded-lg bg-slate-50 p-4">
                      <h3 className="text-sm">Internal staff note</h3>
                      <p className="mt-2 text-sm">{record.internalNote}</p>
                    </div>
                  )}
                </>
              )}
              {tab === "Inspection" && (
                <>
                  <h2 className="text-lg">Inspection findings</h2>
                  <p className="mt-3 text-sm">
                    {record.inspection ?? "Inspection findings have not been submitted."}
                  </p>
                  <h3 className="mt-7 text-base">Required replacement parts</h3>
                  {record.parts.length ? (
                    <ul className="mt-3 space-y-2">
                      {record.parts.map((part) => (
                        <li key={part} className="flex gap-2 text-sm text-muted">
                          <Icon name="tool" className="mt-0.5 size-4" />
                          {part}
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="mt-3 text-sm">No parts have been specified.</p>
                  )}
                  <p className="mt-6 rounded-lg bg-slate-50 p-4 text-xs">
                    Customers purchase required parts independently after approving the proposed
                    work.
                  </p>
                </>
              )}
              {tab === "Estimate" && (
                <>
                  <h2 className="text-lg">Repair estimate</h2>
                  {record.estimate ? (
                    <>
                      <p className="mt-2 text-xs">
                        {record.estimate.reference} · Revision {record.estimate.revision}
                      </p>
                      <p className="mt-5 text-sm">{record.estimate.notes}</p>
                      <div className="mt-6 flex items-center justify-between border-y border-line py-5">
                        <span className="text-sm">Proposed labor</span>
                        <strong className="text-2xl font-semibold">
                          {formatMoney(record.estimate.labor)}
                        </strong>
                      </div>
                      <p className="mt-4 text-xs">
                        Required parts are purchased separately by the customer. Approval applies to
                        this estimate revision.
                      </p>
                    </>
                  ) : (
                    <p className="mt-3 text-sm">
                      An estimate will follow staff review of the inspection.
                    </p>
                  )}
                </>
              )}
              {tab === "Completion" && (
                <>
                  <h2 className="text-lg">Completion report</h2>
                  <p className="mt-3 text-sm">
                    {record.completion ?? "A completion report has not been submitted."}
                  </p>
                  {record.completion && (
                    <p className="mt-5 rounded-lg bg-slate-50 p-4 text-sm">
                      {record.status === "Closed"
                        ? "Staff have verified and closed this service request."
                        : "Staff verification is required before this request can be closed."}
                    </p>
                  )}
                </>
              )}
            </div>
          </section>
          <RequestActions key={record.id} user={user} record={record} data={data} />
        </div>
        <aside className="space-y-6">
          <section className="rounded-xl border border-line bg-white p-6">
            <h2 className="text-lg">Service progress</h2>
            <ol className="mt-6">
              {requestStages.map((stage, index) => (
                <li
                  key={stage}
                  aria-current={index === progress[record.status] ? "step" : undefined}
                  className="relative flex gap-3 pb-5 last:pb-0"
                >
                  <span
                    className={`relative z-10 grid size-6 shrink-0 place-items-center rounded-full border text-[10px] ${index < progress[record.status] ? "border-navy bg-navy text-white" : index === progress[record.status] ? "border-brand bg-rose-50 text-brand" : "border-line bg-white text-slate-400"}`}
                  >
                    {index < progress[record.status] ? (
                      <Icon name="check" className="size-3" />
                    ) : (
                      index + 1
                    )}
                  </span>
                  {index < requestStages.length - 1 && (
                    <span className="absolute top-6 bottom-0 left-3 w-px bg-line" />
                  )}
                  <span
                    className={`pt-0.5 text-xs ${index === progress[record.status] ? "font-semibold text-navy" : "text-muted"}`}
                  >
                    {stage}
                  </span>
                </li>
              ))}
            </ol>
          </section>
          {record.appointment && (
            <section className="rounded-xl border border-line bg-white p-6">
              <Icon name="calendar" className="mb-4 size-5 text-brand" />
              <h2 className="text-base">{record.appointment.kind} appointment</h2>
              <p className="mt-3 text-sm">
                {new Intl.DateTimeFormat("en-US", {
                  timeZone: "America/Chicago",
                  dateStyle: "medium",
                  timeStyle: "short",
                }).format(new Date(record.appointment.startsAt))}{" "}
                CT
              </p>
            </section>
          )}
        </aside>
      </div>
    </>
  );
}
