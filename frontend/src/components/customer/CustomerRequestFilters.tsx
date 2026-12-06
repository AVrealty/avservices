import { services } from "@/content/site";
import { customerStatusLabel } from "@/utils/customerLabels";
import { Icon } from "@/components/common/Icon";
const statuses = [
  "submitted",
  "under_review",
  "assigned",
  "inspection_scheduled",
  "inspection_review",
  "ready_for_estimate",
  "awaiting_approval",
  "estimate_changes_requested",
  "awaiting_parts",
  "ready_for_repair",
  "repair_in_progress",
  "completion_review",
  "awaiting_customer_confirmation",
  "completion_issue_reported",
  "ready_to_close",
  "closed",
];
export function CustomerRequestFilters({
  params,
  filter,
  clear,
}: {
  params: URLSearchParams;
  filter: (name: string, value: string) => void;
  clear: () => void;
}) {
  const extra = ["status", "priority", "category", "from", "to"].filter((name) =>
    params.has(name),
  ).length;
  return (
    <div className="relative space-y-4 px-4 pt-5 sm:px-5">
      <div className="flex flex-wrap items-center gap-3">
        <form
          className="flex min-w-0 flex-1 gap-2 sm:mr-28"
          onSubmit={(event) => {
            event.preventDefault();
            filter("q", String(new FormData(event.currentTarget).get("reference") ?? "").trim());
          }}
        >
          <label className="relative min-w-0 flex-1">
            <span className="sr-only">Search requests or services</span>
            <Icon name="search" className="absolute top-3 left-3 size-5 text-slate-500" />
            <input
              key={params.get("q") ?? params.get("reference")}
              name="reference"
              defaultValue={params.get("q") ?? params.get("reference") ?? ""}
              placeholder="Search requests or services"
              maxLength={100}
              className="h-11 w-full rounded-lg border border-line pr-3 pl-10 text-sm"
            />
          </label>
          <button className="sr-only focus:not-sr-only focus:rounded-lg focus:border focus:border-line focus:px-3">
            Search
          </button>
        </form>
        <label>
          <span className="sr-only">Sort requests</span>
          <select
            value={params.get("sort") ?? "newest"}
            onChange={(event) => filter("sort", event.target.value)}
            className="h-11 w-32 rounded-lg border border-line bg-white px-3 text-sm sm:w-36"
          >
            <option value="newest">Newest first</option>
            <option value="oldest">Oldest first</option>
          </select>
        </label>
      </div>
      <details className="group sm:mt-0!">
        <summary className="flex w-fit cursor-pointer list-none items-center gap-2 rounded-lg border border-line px-3 py-2.5 text-sm font-semibold text-navy hover:bg-slate-50 sm:absolute sm:top-5 sm:right-44 [&::-webkit-details-marker]:hidden">
          <Icon name="filter" className="size-4" />
          Filters{extra ? ` (${extra})` : ""}
        </summary>
        <div className="mt-4 grid gap-4 border-t border-line pt-4 sm:grid-cols-2 xl:grid-cols-3">
          <label className="text-sm">
            Request stage
            <select
              aria-label="Filter request status"
              value={params.get("status") ?? ""}
              onChange={(event) => filter("status", event.target.value)}
              className="mt-2 h-11 w-full rounded-lg border border-line bg-white px-3"
            >
              <option value="">All stages</option>
              {statuses.map((status) => (
                <option key={status} value={status}>
                  {customerStatusLabel(status)}
                </option>
              ))}
            </select>
          </label>
          <label className="text-sm">
            Priority
            <select
              value={params.get("priority") ?? ""}
              onChange={(event) => filter("priority", event.target.value)}
              className="mt-2 h-11 w-full rounded-lg border border-line bg-white px-3"
            >
              <option value="">All priorities</option>
              <option value="high">High</option>
              <option value="normal">Normal</option>
              <option value="low">Low</option>
            </select>
          </label>
          <label className="text-sm">
            Service type
            <select
              value={params.get("category") ?? ""}
              onChange={(event) => filter("category", event.target.value)}
              className="mt-2 h-11 w-full rounded-lg border border-line bg-white px-3"
            >
              <option value="">All services</option>
              {services.map((service) => (
                <option key={service.id} value={service.id}>
                  {service.name}
                </option>
              ))}
            </select>
          </label>
          <label className="text-sm">
            Submitted from
            <input
              type="date"
              value={params.get("from") ?? ""}
              onChange={(event) => filter("from", event.target.value)}
              className="mt-2 h-11 w-full rounded-lg border border-line px-3"
            />
          </label>
          <label className="text-sm">
            Submitted through
            <input
              type="date"
              value={params.get("to") ?? ""}
              onChange={(event) => filter("to", event.target.value)}
              className="mt-2 h-11 w-full rounded-lg border border-line px-3"
            />
          </label>
          <p className="text-xs text-muted sm:col-span-2 lg:col-span-4">
            Submission dates use Central Time.
          </p>
        </div>
      </details>
      {params.toString() && (
        <button type="button" onClick={clear} className="text-sm text-muted underline">
          Clear filters
        </button>
      )}
    </div>
  );
}
