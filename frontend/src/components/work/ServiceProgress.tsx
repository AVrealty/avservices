import { useState } from "react";
import type { ServiceWork, WorkEstimate, WorkServiceItem } from "@/types/work";
import type { Role } from "@/services/auth";
import type { useWorkOperation } from "./useWorkOperation";

function label(service: WorkServiceItem, approved: boolean) {
  if (service.customerDecision === "confirmed") return "Customer confirmed completion";
  if (service.customerDecision === "issue_reported") return "Follow-up requested";
  if (service.completionStatus === "submitted") return "Staff reviewing completed work";
  if (service.completionStatus === "accepted") return "Awaiting customer confirmation";
  if (service.completionStatus === "changes_requested") return "Report changes requested";
  if (service.workStarted) return "Work in progress";
  if (approved && !service.partsReady) return "Awaiting required parts";
  if (!approved && (!service.inspectionRequired || service.inspectionComplete))
    return "Ready for estimate";
  if (!service.assigned) return "Awaiting technician assignment";
  return approved
    ? "Ready for service visit"
    : service.inspectionRequired
      ? "Inspection required"
      : "Ready for estimate";
}
export function ServiceProgress({
  work,
  role,
  estimate,
  operation,
}: {
  work: ServiceWork;
  role: Role;
  estimate?: WorkEstimate;
  operation: ReturnType<typeof useWorkOperation>;
}) {
  const [selected, setSelected] = useState<string[]>([]);
  const services = work.services ?? [],
    available = services.filter((service) => service.canStart && service.assigned);
  const readyIds = selected.filter((id) => available.some((service) => service.id === id));
  return (
    <section className="rounded-lg border border-line p-5" aria-label="Progress by service">
      <h3 className="text-lg">Your services</h3>
      <ul className="mt-4 divide-y divide-line">
        {services.map((service) => (
          <li key={service.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
            <div>
              <p className="text-sm font-semibold text-navy">{service.name}</p>
              <p
                className={`mt-1 text-xs ${service.customerDecision === "issue_reported" ? "text-orange-800" : service.customerDecision === "confirmed" ? "text-green-800" : "text-muted"}`}
              >
                {label(service, estimate?.status === "accepted")}
              </p>
              {service.customerNote && (
                <p className="mt-2 max-w-xl whitespace-pre-wrap break-words text-sm">
                  {service.customerNote}
                </p>
              )}
            </div>
            {role === "staff" && service.canStart && service.assigned && (
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  aria-label={`Start ${service.name}`}
                  disabled={operation.locked}
                  checked={selected.includes(service.id)}
                  onChange={(event) =>
                    setSelected((previous) =>
                      event.target.checked
                        ? [...previous, service.id]
                        : previous.filter((id) => id !== service.id),
                    )
                  }
                />
                Start work
              </label>
            )}
          </li>
        ))}
      </ul>
      {role === "staff" && estimate?.status === "accepted" && available.length > 0 && (
        <button
          disabled={operation.locked || !readyIds.length}
          className="mt-4 rounded bg-brand px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-40"
          onClick={() => {
            if (
              window.confirm(
                "Start the selected approved services with their assigned technicians?",
              )
            )
              void operation.run({
                action: "repair_start",
                id: estimate.id,
                expectedVersion: estimate.version,
                requestItemIds: readyIds,
              });
          }}
        >
          Start selected work
        </button>
      )}
    </section>
  );
}
