import { useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { parsePhoneNumberFromString } from "libphonenumber-js/max";
import type { CustomerOverview } from "@/types/customer";
import { money } from "@/types/work";
import { useCustomerResource } from "@/components/customer/useCustomerResource";
import { LoadingProgress } from "@/components/common/LoadingProgress";
import { useCustomerOperation } from "@/components/customer/useCustomerOperation";
import { CustomerLoadState } from "@/components/customer/CustomerLoadState";
import { CustomerAvatar } from "@/components/customer/CustomerAvatar";
import { ExpandableSection } from "@/components/customer/ExpandableSection";
import { CustomerRequestSection } from "@/components/customer/CustomerRequestSection";
import { CustomerTimeline } from "@/components/customer/CustomerTimeline";
import { CustomerPartsCard } from "@/components/customer/CustomerPartsCard";
import { CompletionCard } from "@/components/work/CompletionCard";
import { WorkFeedback } from "@/components/work/WorkFeedback";
import { AuthNotice } from "@/components/auth/AuthNotice";
import { customerStage, customerServiceStatus, customerStatusLabel } from "@/utils/customerLabels";
import { inspectionDateLabel } from "@/utils/inspectionDate";
import { StatusBadge } from "@/components/dashboard/StatusBadge";
import { PaymentCard } from "@/components/work/PaymentCard";
import { Icon } from "@/components/common/Icon";

function formatPhone(phone: string | null | undefined) {
  if (!phone) return null;
  const parsed = parsePhoneNumberFromString(phone);
  return parsed ? parsed.formatInternational() : phone;
}

export function CustomerRequestPage({ id }: { id: string }) {
  const location = useLocation();
  const resource = useCustomerResource<CustomerOverview>(`/customer/requests/${id}/overview`);
  const [saved, setSaved] = useState<CustomerOverview | null>(null);
  const overview =
    saved && (!resource.data || saved.version > resource.data.version) ? saved : resource.data;
  const operation = useCustomerOperation(id, overview?.version ?? 0, (result) =>
    setSaved(result.overview),
  );
  const refresh = () => {
    if (!operation.locked) resource.reload();
  };
  if (
    !overview ||
    !Array.isArray(overview.services) ||
    !Array.isArray(overview.assignments) ||
    !Array.isArray(overview.completions)
  )
    return (
      <CustomerLoadState
        error={
          resource.error ??
          (overview ? "Your service progress could not be loaded. Please try again." : undefined)
        }
        retry={resource.reload}
        label="Loading your current service progress…"
      />
    );
  const [title, description] = customerStage(overview.status);
  const back =
    typeof location.state?.from === "string" &&
    /^\/customer\/requests(?:\?|$)/.test(location.state.from)
      ? location.state.from
      : "/customer/requests";
  return (
    <div className="mx-auto max-w-7xl space-y-6">
      {resource.refreshing && <LoadingProgress />}
      <Link
        to={back}
        state={{ restoreList: true }}
        className="inline-flex text-sm font-semibold text-brand"
      >
        ← Back to my requests
      </Link>
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-sm text-muted">Service request</p>
          <h1 className="mt-1 text-3xl sm:text-4xl">{overview.reference}</h1>
          <p className="mt-2 text-sm text-muted">
            {overview.services.map((item) => item.name).join(" · ")}
          </p>
        </div>
        <StatusBadge status={customerStatusLabel(overview.status)} />
      </header>
      {location.state?.submittedReference === overview.reference && (
        <AuthNotice
          tone="success"
          message={`Request ${overview.reference} submitted successfully.`}
        />
      )}
      <WorkFeedback operation={operation} refresh={refresh} />
      {resource.error && <CustomerLoadState error={resource.error} retry={refresh} />}

      <div className="grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_340px] xl:grid-cols-[minmax(0,1fr)_380px]">
        {/* LEFT COLUMN: Main service content & detailed cards */}
        <div className="min-w-0 space-y-6">
          <section
            aria-label="Current service progress"
            className="rounded-2xl border border-line border-t-4 border-t-brand bg-white p-6 sm:p-8"
          >
            <div className="flex items-start justify-between gap-4">
              <div className="min-w-0 flex-1">
                <p className="text-xs font-semibold tracking-wider text-brand uppercase">
                  Current update
                </p>
                <h2 className="mt-2 break-words text-2xl">{title}</h2>
                <p className="mt-3 max-w-2xl text-sm leading-relaxed text-muted">{description}</p>
              </div>
              <button
                type="button"
                onClick={refresh}
                disabled={operation.locked}
                className="shrink-0 text-sm font-semibold text-brand underline disabled:opacity-40"
              >
                Refresh
              </button>
            </div>
            {overview.currentEstimate &&
              ["awaiting_approval", "estimate_changes_requested"].includes(overview.status) && (
                <div className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50/70 p-4">
                  <div>
                    <span className="text-xs font-semibold tracking-wider text-amber-900 uppercase">
                      Estimate ready for your review
                    </span>
                    <strong className="mt-1 block text-lg font-bold text-navy">
                      Version {overview.currentEstimate.revision} ·{" "}
                      {money(overview.currentEstimate.totalCents ?? 0)}
                    </strong>
                    <p className="mt-1 text-xs text-amber-900">
                      Review the full scope and itemized pricing in the Estimates section below.
                    </p>
                  </div>
                </div>
              )}
            {overview.nextVisit && (
              <div className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-slate-50 p-4">
                <span>
                  <span className="text-xs text-muted">Your next visit</span>
                  <strong className="mt-1 block text-navy">
                    {inspectionDateLabel(overview.nextVisit.inspectionDate)}
                  </strong>
                  <span className="mt-1 block text-sm">{overview.nextVisit.technicianName}</span>
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-blue-200 bg-blue-50 px-2.5 py-0.5 text-xs font-semibold text-blue-900">
                  <span className="size-1.5 rounded-full bg-blue-600" />
                  Scheduled visit
                </span>
              </div>
            )}
            <div className="mt-6 space-y-3">
              {overview.services.map((service) => (
                <div
                  key={service.id}
                  className="flex flex-wrap justify-between gap-2 border-t border-line pt-3 text-sm"
                >
                  <strong>{service.name}</strong>
                  <span className="text-muted">
                    {overview.status === "closed"
                      ? "Complete"
                      : customerServiceStatus(service, overview.status)}
                  </span>
                </div>
              ))}
            </div>

            {overview.assignments.length > 0 && (
              <div className="mt-6 border-t border-line pt-5">
                <h3 className="mb-3 text-xs font-semibold tracking-wider text-muted uppercase">
                  Assigned {overview.assignments.length === 1 ? "Technician" : "Technicians"}
                </h3>
                <div className="grid gap-3 sm:grid-cols-2">
                  {overview.assignments.map((technician) => (
                    <div
                      key={technician.id}
                      className="flex flex-col justify-between rounded-xl border border-line bg-slate-50/70 p-4"
                    >
                      <div>
                        <div className="flex items-start gap-3">
                          <CustomerAvatar name={technician.name} url={technician.avatarUrl} />
                          <div className="min-w-0 flex-1">
                            <strong className="block truncate text-sm font-semibold text-navy">
                              {technician.name}
                            </strong>
                            <p className="mt-0.5 text-xs text-muted">
                              {technician.services.join(" · ") || "Assigned services"}
                            </p>
                          </div>
                        </div>

                        <div className="mt-3 space-y-1.5 border-t border-line/60 pt-2.5 text-xs">
                          {technician.phone && (
                            <div className="flex items-center gap-2">
                              <Icon name="phone" className="size-3.5 shrink-0 text-brand" />
                              <span className="text-muted">Primary:</span>
                              <a
                                href={`tel:${technician.phone}`}
                                className="font-medium text-navy hover:text-brand hover:underline"
                              >
                                {formatPhone(technician.phone)}
                              </a>
                            </div>
                          )}
                          {technician.secondaryPhone && (
                            <div className="flex items-center gap-2">
                              <Icon name="phone" className="size-3.5 shrink-0 text-slate-400" />
                              <span className="text-muted">Secondary:</span>
                              <a
                                href={`tel:${technician.secondaryPhone}`}
                                className="font-medium text-navy hover:text-brand hover:underline"
                              >
                                {formatPhone(technician.secondaryPhone)}
                              </a>
                            </div>
                          )}
                          {technician.email && (
                            <div className="flex items-center gap-2">
                              <Icon name="mail" className="size-3.5 shrink-0 text-brand" />
                              <span className="text-muted">Email:</span>
                              <a
                                href={`mailto:${technician.email}`}
                                className="truncate font-medium text-navy hover:text-brand hover:underline"
                              >
                                {technician.email}
                              </a>
                            </div>
                          )}
                          {!technician.phone && !technician.email && (
                            <p className="text-xs text-muted">Contact details via office.</p>
                          )}
                        </div>
                      </div>

                      {(technician.phone || technician.email) && (
                        <div className="mt-3 flex flex-wrap gap-2 border-t border-line/60 pt-2.5">
                          {technician.phone && (
                            <a
                              href={`tel:${technician.phone}`}
                              className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-white px-2.5 py-1 text-xs font-semibold text-navy hover:bg-slate-100"
                            >
                              <Icon name="phone" className="size-3 text-brand" />
                              Call
                            </a>
                          )}
                          {technician.email && (
                            <a
                              href={`mailto:${technician.email}`}
                              className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-white px-2.5 py-1 text-xs font-semibold text-navy hover:bg-slate-100"
                            >
                              <Icon name="mail" className="size-3 text-brand" />
                              Email
                            </a>
                          )}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </section>

          <CustomerPartsCard
            key={`parts:${overview.version}`}
            overview={overview}
            operation={operation}
          />
          {overview.completions.map((completion) => (
            <CompletionCard
              key={`${completion.id}:${overview.version}`}
              completion={completion}
              operation={operation}
              customer
              closed={overview.status === "closed"}
            />
          ))}
          {["ready_to_close", "closed"].includes(overview.status) && (
            <PaymentCard requestId={id} version={overview.version} onUpdated={refresh} />
          )}

          <div className="space-y-3">
            <ExpandableSection
              title="Original request"
              description="Your description and service address"
            >
              {() => (
                <CustomerRequestSection requestId={id} kind="details" version={overview.version} />
              )}
            </ExpandableSection>
            <ExpandableSection title="Your uploaded photos and videos">
              {() => (
                <CustomerRequestSection
                  requestId={id}
                  kind="attachments"
                  version={overview.version}
                />
              )}
            </ExpandableSection>
            <ExpandableSection title="Assigned technicians">
              {() => (
                <CustomerRequestSection
                  requestId={id}
                  kind="assignments"
                  version={overview.version}
                />
              )}
            </ExpandableSection>
            <ExpandableSection
              title="Estimates"
              description="Pricing, approvals and earlier versions"
            >
              {() => (
                <CustomerRequestSection
                  requestId={id}
                  kind="estimates"
                  version={overview.version}
                />
              )}
            </ExpandableSection>
            <ExpandableSection
              title="Appointments"
              description="Scheduled, earlier and cancelled visits"
            >
              {() => (
                <CustomerRequestSection requestId={id} kind="visits" version={overview.version} />
              )}
            </ExpandableSection>
            <ExpandableSection
              title="Completed work"
              description="Shared work summaries and your responses"
            >
              {() => (
                <CustomerRequestSection
                  requestId={id}
                  kind="completions"
                  version={overview.version}
                />
              )}
            </ExpandableSection>
          </div>
        </div>

        {/* RIGHT COLUMN: Service History / Timeline Card */}
        <aside aria-label="Service activity history" className="min-w-0">
          <div className="rounded-2xl border border-line bg-white p-5 shadow-xs lg:sticky lg:top-6">
            <div className="mb-4 flex items-center justify-between border-b border-line pb-3">
              <div>
                <h2 className="text-base font-bold text-navy">Service History</h2>
                <p className="text-xs text-muted">Chronological activity timeline</p>
              </div>
              <Icon name="clock" className="size-5 text-brand" />
            </div>
            <CustomerTimeline key={overview.version} requestId={id} />
          </div>
        </aside>
      </div>
    </div>
  );
}
