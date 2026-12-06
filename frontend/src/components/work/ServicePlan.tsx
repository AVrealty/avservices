import { useState } from "react";
import type { WorkServiceItem } from "@/types/work";
import type { useWorkOperation } from "./useWorkOperation";

export function ServicePlan({
  services,
  operation,
}: {
  services: WorkServiceItem[];
  operation: ReturnType<typeof useWorkOperation>;
}) {
  const [choices, setChoices] = useState(
    services.map((service) => ({ id: service.id, inspectionRequired: service.inspectionRequired })),
  );
  return (
    <form
      className="rounded-lg border border-line p-5"
      onSubmit={(event) => {
        event.preventDefault();
        void operation.run({ action: "service_plan", services: choices });
      }}
    >
      <h3 className="text-lg">Plan the services</h3>
      <fieldset disabled={operation.locked} className="mt-4 space-y-4 disabled:opacity-60">
        {services.map((service) => (
          <label
            key={service.id}
            className="grid items-center gap-2 text-sm font-medium sm:grid-cols-2"
          >
            {service.name}
            <select
              aria-label={`Inspection requirement for ${service.name}`}
              className="rounded border border-line bg-white p-3 text-sm"
              value={
                choices.find((choice) => choice.id === service.id)?.inspectionRequired
                  ? "inspection"
                  : "direct"
              }
              onChange={(event) =>
                setChoices((previous) =>
                  previous.map((choice) =>
                    choice.id === service.id
                      ? { ...choice, inspectionRequired: event.target.value === "inspection" }
                      : choice,
                  ),
                )
              }
            >
              <option value="inspection">On-site inspection required</option>
              <option value="direct">Quote from request details</option>
            </select>
          </label>
        ))}
        <button className="rounded bg-navy px-4 py-2.5 text-sm font-semibold text-white">
          Save service plan
        </button>
      </fieldset>
    </form>
  );
}
