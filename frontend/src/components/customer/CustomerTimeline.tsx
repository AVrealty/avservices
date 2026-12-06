import { ServiceTimeline } from "@/components/common/ServiceTimeline";
import { useState } from "react";
import type { CustomerEvent } from "@/types/customer";
import { useCustomerResource } from "./useCustomerResource";
import { CustomerLoadState } from "./CustomerLoadState";
import { CustomerAvatar } from "./CustomerAvatar";
import { customerEventLabel } from "@/utils/customerLabels";

type History = { events: CustomerEvent[]; nextBefore: number | null };
export function CustomerTimeline({
  requestId,
  version = 0,
}: {
  requestId: string;
  version?: number;
}) {
  const [before, setBefore] = useState<number | null>(null),
    [earlier, setEarlier] = useState<CustomerEvent[]>([]);
  const resource = useCustomerResource<History>(
    `/customer/requests/${requestId}/sections/history${before ? `?before=${before}` : ""}`,
    version,
  );
  const events = [...earlier, ...(resource.data?.events ?? [])];
  const unique = [...new Map(events.map((event) => [event.id, event])).values()];
  return (
    <section aria-label="Request activity history">
      <p className="mb-6 text-sm text-muted">
        Newest updates first. All times are shown in Central Time.
      </p>
      {!resource.data && (
        <CustomerLoadState
          error={resource.error}
          retry={resource.reload}
          label="Loading request updates…"
        />
      )}
      <ServiceTimeline
        entries={unique.map((event) => ({
          id: event.id,
          title: customerEventLabel(event),
          createdAt: event.createdAt,
          avatar: <CustomerAvatar name={event.actor.name} url={event.actor.avatarUrl} />,
          actor: `${event.actor.name}${event.actor.isYou ? " (you)" : ""} · ${event.actor.role === "customer" ? "Customer" : event.actor.role === "technician" ? "Technician" : event.actor.role === "admin" ? "Admin" : "Staff"}`,
        }))}
      />
      {resource.data && !unique.length && (
        <p className="text-sm text-muted">No updates have been recorded yet.</p>
      )}
      {resource.data?.nextBefore && (
        <button
          type="button"
          className="mt-6 rounded-lg border border-line px-4 py-2.5 text-sm font-semibold"
          onClick={() => {
            setEarlier(unique);
            setBefore(resource.data!.nextBefore);
          }}
        >
          Show older updates
        </button>
      )}
    </section>
  );
}
