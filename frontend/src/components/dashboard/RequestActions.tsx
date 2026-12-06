import { useState } from "react";
import type { AuthUser } from "@/services/auth";
import type { ServiceRecord, WorkspaceData } from "@/types/dashboard";

const fieldClass = "mt-2 w-full rounded-lg border border-line bg-white px-3 py-2.5 text-sm";
export function RequestActions({
  user,
  record,
  data,
}: {
  user: AuthUser;
  record: ServiceRecord;
  data: WorkspaceData;
}) {
  const [revision, setRevision] = useState(false);
  const staff = user.role === "staff";
  const inspection = user.role === "technician" && record.status === "Inspection scheduled";
  const completion = user.role === "technician" && record.status === "Repair scheduled";
  const assignment = staff && record.status === "Under review";
  const review = staff && record.status === "Awaiting verification";
  const approval = user.role === "customer" && record.status === "Awaiting approval";
  const parts = user.role === "customer" && record.status === "Waiting for parts";
  if (
    !inspection &&
    !completion &&
    !assignment &&
    !review &&
    !approval &&
    !parts &&
    !(staff && record.estimate)
  )
    return null;
  return (
    <section className="rounded-xl border border-line bg-white p-6">
      <h2 className="text-lg">
        {inspection
          ? "Inspection report"
          : completion
            ? "Completion report"
            : assignment
              ? "Assign an inspection"
              : review
                ? "Verify completed work"
                : approval
                  ? "Your decision"
                  : parts
                    ? "Parts readiness"
                    : "Estimate revision"}
      </h2>
      <p className="mt-2 text-sm">
        {data.preview
          ? "Explore the form below. This is a design preview; nothing will be submitted."
          : "This action will be available when service management opens."}
      </p>
      <form className="mt-5 space-y-5" onSubmit={(event) => event.preventDefault()}>
        {inspection && (
          <>
            <label className="block text-sm font-medium">
              Inspection findings
              <textarea
                name="findings"
                rows={4}
                className={fieldClass}
                placeholder="Describe the issue found during inspection"
              />
            </label>
            <label className="block text-sm font-medium">
              Recommended work
              <textarea
                name="recommendations"
                rows={3}
                className={fieldClass}
                placeholder="Explain the recommended repair"
              />
            </label>
            <label className="block text-sm font-medium">
              Required replacement parts
              <textarea
                name="parts"
                rows={2}
                className={fieldClass}
                placeholder="List parts the customer will need to purchase"
              />
            </label>
          </>
        )}
        {completion && (
          <>
            <label className="block text-sm font-medium">
              Work completed
              <textarea
                name="completion"
                rows={4}
                className={fieldClass}
                placeholder="Describe the repair and any follow-up information"
              />
            </label>
            <label className="block text-sm font-medium">
              Completion photos
              <input
                type="file"
                accept="image/*"
                disabled
                className="mt-2 block w-full rounded-lg border border-dashed border-line p-4 text-xs disabled:opacity-50"
              />
            </label>
          </>
        )}
        {assignment && (
          <>
            <label className="block text-sm font-medium">
              Verified technician
              <select className={fieldClass} defaultValue="">
                <option value="" disabled>
                  Select a technician
                </option>
                {data.people
                  .filter(
                    (person) =>
                      person.role === "technician" &&
                      person.technicianStatus === "verified" &&
                      person.status === "active",
                  )
                  .map((person) => (
                    <option key={person.id} value={person.id}>
                      {person.fullName}
                    </option>
                  ))}
              </select>
            </label>
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="block text-sm font-medium">
                Inspection date
                <input type="date" className={fieldClass} />
              </label>
              <label className="block text-sm font-medium">
                Time (Central)
                <input type="time" className={fieldClass} />
              </label>
            </div>
          </>
        )}
        {review && (
          <label className="block text-sm font-medium">
            Review notes
            <textarea
              rows={4}
              className={fieldClass}
              placeholder="Document the completion review"
            />
          </label>
        )}
        {approval && (
          <p className="rounded-lg bg-slate-50 p-4 text-sm">
            Review the proposed work, labor, and required parts before approving. Repairs begin
            after approval and parts readiness.
          </p>
        )}
        {parts && (
          <label className="flex items-start gap-3 text-sm">
            <input type="checkbox" className="mt-1 size-4 accent-brand" />I have purchased the
            required parts and they are available at the property.
          </label>
        )}
        {staff && record.estimate && (
          <>
            <button
              type="button"
              onClick={() => setRevision(!revision)}
              aria-expanded={revision}
              className="text-sm font-medium text-brand underline"
            >
              {revision ? "Close revision draft" : "Prepare a revision draft"}
            </button>
            {revision && (
              <div className="space-y-4">
                <p className="text-xs">
                  A revision is a new version. The previous estimate stays in its history.
                </p>
                <label className="block text-sm font-medium">
                  Proposed labor (USD)
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    defaultValue={record.estimate.labor}
                    className={fieldClass}
                  />
                </label>
                <label className="block text-sm font-medium">
                  Scope and revision notes
                  <textarea rows={4} className={fieldClass} defaultValue={record.estimate.notes} />
                </label>
              </div>
            )}
          </>
        )}
        <div className="flex flex-wrap gap-3">
          <button
            type="submit"
            disabled
            className="rounded-lg bg-brand px-5 py-3 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50"
          >
            {inspection
              ? "Submit inspection"
              : completion
                ? "Submit for staff review"
                : assignment
                  ? "Assign and schedule"
                  : review
                    ? "Verify and close request"
                    : approval
                      ? "Approve estimate"
                      : parts
                        ? "Confirm parts are ready"
                        : "Send revision"}
          </button>
          {approval && (
            <button
              type="button"
              disabled
              className="rounded-lg border border-line px-5 py-3 text-sm font-medium disabled:cursor-not-allowed disabled:opacity-50"
            >
              Request a revision
            </button>
          )}
        </div>
        <p className="text-xs">Submission is not available in this release.</p>
      </form>
    </section>
  );
}
