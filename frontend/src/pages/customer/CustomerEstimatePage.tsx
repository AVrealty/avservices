import { Link, useLocation } from "react-router-dom";
import { useCustomerResource } from "@/components/customer/useCustomerResource";
import { LoadingProgress } from "@/components/common/LoadingProgress";
import { useCustomerOperation } from "@/components/customer/useCustomerOperation";
import { CustomerLoadState } from "@/components/customer/CustomerLoadState";
import { ExpandableSection } from "@/components/customer/ExpandableSection";
import { CustomerRequestSection } from "@/components/customer/CustomerRequestSection";
import { EstimateCard } from "@/components/work/EstimateCard";
import { WorkFeedback } from "@/components/work/WorkFeedback";
import type { CustomerEstimate } from "@/types/customer";
import type { ServiceWork } from "@/types/work";
import { Icon } from "@/components/common/Icon";

export function CustomerEstimatePage({ id }: { id: string }) {
  const location = useLocation();
  const resource = useCustomerResource<CustomerEstimate>(`/customer/estimates/${id}`);
  const data =
    resource.data?.estimate &&
    Array.isArray(resource.data.services) &&
    Array.isArray(resource.data.estimate.parts)
      ? resource.data
      : undefined;
  const operation = useCustomerOperation(
    data?.requestId ?? "",
    data?.version ?? 0,
    resource.reload,
  );
  const back =
    typeof location.state?.from === "string" &&
    /^\/customer\/estimates(?:\?|$)/.test(location.state.from)
      ? location.state.from
      : "/customer/estimates";
  const work: ServiceWork | null = data
    ? {
        viewerId: data.viewerId,
        requestId: data.requestId,
        version: data.version,
        status: data.status,
        currentEstimateId: data.currentEstimateId,
        inspectionReady: false,
        completionReady: false,
        assignments: [],
        reports: [],
        estimates: [data.estimate],
        services: data.services.map((service) => ({
          ...service,
          inspectionRequired: false,
          assigned: false,
          workStarted: false,
          partsReady: false,
          completionStatus: null,
          customerDecision: null,
          customerNote: null,
          canStart: false,
          canReport: false,
        })),
      }
    : null;
  return (
    <div className="mx-auto max-w-4xl space-y-6">
      {resource.refreshing && <LoadingProgress />}
      {data && resource.error && (
        <CustomerLoadState error={resource.error} retry={resource.reload} />
      )}
      <Link
        to={back}
        state={{ restoreList: true }}
        aria-label="Back to estimates"
        className="inline-flex items-center gap-2 rounded-lg border border-line bg-white px-4 py-2.5 text-sm font-semibold text-navy hover:bg-slate-50"
      >
        <Icon name="arrow" className="size-4 rotate-180" />
        Back
      </Link>
      <WorkFeedback operation={operation} refresh={resource.reload} />
      {!data || !work ? (
        <CustomerLoadState
          error={
            resource.error ??
            (resource.data ? "Your estimate could not be loaded. Please try again." : undefined)
          }
          retry={resource.reload}
          label="Loading your estimate…"
        />
      ) : (
        <>
          {data.currentEstimateId && data.currentEstimateId !== id && (
            <p className="rounded-lg border border-orange-200 bg-orange-50 p-4 text-sm text-orange-950">
              This is an earlier estimate.{" "}
              <Link
                to={`/customer/estimates/${data.currentEstimateId}`}
                className="font-semibold underline"
              >
                View the latest estimate
              </Link>
              .
            </p>
          )}
          <EstimateCard
            key={`${data.estimate.id}:${data.estimate.version}:${data.version}`}
            estimate={data.estimate}
            work={work}
            role="customer"
            operation={operation}
            allowPartsConfirmation={false}
            standalone
          />
          <ExpandableSection
            title={
              data.currentEstimateId === id
                ? "Earlier estimate versions"
                : "Other estimate versions"
            }
          >
            {() => (
              <CustomerRequestSection
                requestId={data.requestId}
                kind="estimates"
                excludeEstimateId={id}
              />
            )}
          </ExpandableSection>
          <Link
            to={`/customer/requests/${data.requestId}`}
            className="inline-flex text-sm font-semibold text-brand underline"
          >
            View service progress →
          </Link>
        </>
      )}
    </div>
  );
}
