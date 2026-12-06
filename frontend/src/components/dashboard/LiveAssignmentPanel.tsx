import type { SavedRequest } from "@/types/requests";
import type { Role } from "@/services/auth";
import { inspectionDateLabel } from "@/utils/inspectionDate";
import { useServiceOperation } from "@/components/staff/useServiceOperation";
import { OperationFeedback } from "@/components/staff/OperationFeedback";
import { AssignmentForm } from "@/components/staff/AssignmentForm";
import { AssignmentActions } from "@/components/staff/AssignmentActions";
import { AppointmentControls } from "@/components/staff/AppointmentControls";

export function LiveAssignmentPanel({
  request,
  role,
  onUpdated,
  onRefresh,
}: {
  request: SavedRequest;
  role: Role;
  onUpdated: (request: SavedRequest) => void;
  onRefresh: () => void;
}) {
  const operation = useServiceOperation(onUpdated);
  const groups = request.assignments ?? [],
    staff = role === "staff" && !["submitted", "closed", "ready_to_close"].includes(request.status);
  const beforeEstimate = [
    "under_review",
    "assigned",
    "inspection_scheduled",
    "inspection_review",
    "ready_for_estimate",
  ].includes(request.status);
  const editableGroup = (group: (typeof groups)[number]) =>
    staff &&
    (beforeEstimate ||
      group.services
        .filter((service) => !service.releasedAt)
        .every((service) =>
          request.items.some(
            (item) =>
              item.id === service.id && item.inspectionRequired === false && !item.workStartedAt,
          ),
        ));
  const active = groups.filter((group) => group.status === "active"),
    ended = groups.filter((group) => group.status === "ended");
  return (
    <section
      aria-label="Request assignments"
      className="rounded-xl border border-line bg-white p-6 sm:p-8"
    >
      <h2 className="text-xl">
        {role === "technician" ? "Your assigned services" : "Technician assignments"}
      </h2>
      <div className="mt-5 space-y-5">
        {staff && <OperationFeedback operation={operation} onRefresh={onRefresh} />}
        {!active.length && (
          <p className="text-sm text-muted">No technician has been assigned yet.</p>
        )}
        {active.map((group) => (
          <article
            key={group.id}
            aria-label={`Assignment: ${group.technician.fullName}`}
            className="rounded-lg border border-line p-5"
          >
            <div className="flex items-center gap-3">
              {group.technician.avatarUrl && (
                <img
                  src={group.technician.avatarUrl}
                  alt=""
                  className="size-10 rounded-full object-cover"
                />
              )}
              <h3 className="text-base">{group.technician.fullName}</h3>
            </div>
            {group.technician.eligible === false && (
              <p className="mt-2 text-sm text-orange-800">
                This technician is currently unavailable for new visits.
              </p>
            )}
            <ul className="mt-3 flex flex-wrap gap-2">
              {group.services
                .filter((item) => !item.releasedAt)
                .map((item) => (
                  <li key={item.id} className="rounded bg-paper px-2 py-1 text-xs">
                    {item.categoryName}
                  </li>
                ))}
            </ul>
            <div className="mt-4 space-y-3">
              {!group.appointments.length && (
                <p className="text-sm text-muted">A service visit has not been scheduled.</p>
              )}
              {group.appointments.map((visit) => (
                <section
                  key={visit.id}
                  aria-label={`Service visit: ${group.technician.fullName}`}
                  className="rounded border border-line bg-slate-50 p-4"
                >
                  <p className="text-sm font-medium">
                    Visit date: {inspectionDateLabel(visit.inspectionDate)}
                  </p>
                  <p className="mt-1 text-xs">
                    {visit.status === "cancelled" ? "Cancelled" : "Planned visit"}
                  </p>
                  {staff && (visit.canManage ?? editableGroup(group)) && (
                    <AppointmentControls
                      appointment={visit}
                      disabled={operation.locked}
                      onReschedule={(times) =>
                        operation.perform(`/staff/appointments/${visit.id}/reschedule`, {
                          ...times,
                          expectedRequestVersion: request.version,
                          expectedVersion: visit.version,
                        })
                      }
                      onCancel={() =>
                        operation.perform(`/staff/appointments/${visit.id}/cancel`, {
                          expectedRequestVersion: request.version,
                          expectedVersion: visit.version,
                        })
                      }
                    />
                  )}
                </section>
              ))}
            </div>
            {staff && (
              <AssignmentActions
                canChangeAssignment={editableGroup(group)}
                assignment={group}
                disabled={operation.locked}
                onReassign={(technicianId, requestItemIds) =>
                  operation.perform(`/staff/assignments/${group.id}/reassign`, {
                    technicianId,
                    requestItemIds,
                    expectedRequestVersion: request.version,
                    expectedVersion: group.version,
                  })
                }
                onEnd={() =>
                  operation.perform(`/staff/assignments/${group.id}/end`, {
                    expectedRequestVersion: request.version,
                    expectedVersion: group.version,
                  })
                }
                onSchedule={(times) =>
                  operation.perform(`/staff/assignments/${group.id}/appointments`, {
                    ...times,
                    expectedRequestVersion: request.version,
                    expectedVersion: group.version,
                  })
                }
              />
            )}
          </article>
        ))}
        {role !== "technician" &&
          request.items.some(
            (item) =>
              !active.some((group) =>
                group.services.some((service) => service.id === item.id && !service.releasedAt),
              ),
          ) && (
            <ul aria-label="Unassigned services" className="space-y-2 text-sm">
              {request.items
                .filter(
                  (item) =>
                    !active.some((group) =>
                      group.services.some(
                        (service) => service.id === item.id && !service.releasedAt,
                      ),
                    ),
                )
                .map((item) => (
                  <li key={item.id}>
                    {item.categoryName} <span className="ml-2 text-muted">Awaiting assignment</span>
                  </li>
                ))}
            </ul>
          )}
        {staff && (
          <AssignmentForm
            request={request}
            disabled={operation.locked}
            onAssign={(technicianId, requestItemIds) =>
              operation.perform(`/staff/requests/${request.id}/assignments`, {
                technicianId,
                requestItemIds,
                expectedRequestVersion: request.version,
              })
            }
          />
        )}
        {ended.length > 0 && ["staff", "admin"].includes(role) && (
          <details>
            <summary className="cursor-pointer text-sm font-medium">
              Recent assignment history
            </summary>
            <ul className="mt-4 space-y-3 text-sm">
              {ended.map((group) => (
                <li key={group.id} className="rounded border border-line p-3">
                  <strong className="font-medium">{group.technician.fullName}</strong>
                  <span className="ml-2 text-muted">Ended</span>
                  <p className="mt-1">
                    {group.services.map((item) => item.categoryName).join(", ")}
                  </p>
                </li>
              ))}
            </ul>
          </details>
        )}
      </div>
    </section>
  );
}
