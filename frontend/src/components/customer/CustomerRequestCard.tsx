import { Link } from "react-router-dom";
import { Icon } from "@/components/common/Icon";
import type { SavedRequestSummary } from "@/types/requests";
import { services } from "@/content/site";
import { customerStage, customerStatusLabel } from "@/utils/customerLabels";
import { inspectionDateLabel } from "@/utils/inspectionDate";

const steps = ["Requested", "Planning", "In progress", "Review", "Payment", "Complete"];
function progress(status: string) {
  if (status === "closed") return 5;
  if (status === "ready_to_close") return 4;
  if (
    ["completion_review", "awaiting_customer_confirmation", "completion_issue_reported"].includes(
      status,
    )
  )
    return 3;
  if (status === "repair_in_progress") return 2;
  if (["submitted", "under_review"].includes(status)) return 0;
  return 1;
}

export function CustomerRequestCard({
  request,
  from,
  remember,
}: {
  request: SavedRequestSummary;
  from: string;
  remember: () => void;
}) {
  const complete = request.status === "closed",
    visit = request.nextVisit;
  const stage = progress(request.status);
  const reviewing = [
    "under_review",
    "inspection_review",
    "completion_review",
    "completion_issue_reported",
    "awaiting_customer_confirmation",
    "ready_to_close",
  ].includes(request.status);
  const tone = complete
    ? "bg-green-50 text-green-800"
    : reviewing
      ? "bg-amber-50 text-amber-700"
      : "bg-blue-50 text-blue-800";
  const names = [...new Set(request.services.map((service) => service.categoryName))];
  const href = `/customer/requests/${request.id}`;
  return (
    <article className="grid gap-5 rounded-xl border border-line bg-white p-4 transition-shadow hover:shadow-md sm:p-5 xl:grid-cols-[minmax(0,.9fr)_minmax(0,1.1fr)] xl:items-center">
      <div className="min-w-0">
        <div className="mb-2 flex flex-wrap gap-2">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${tone}`}
          >
            <Icon
              name={complete ? "check" : reviewing ? "clock" : "calendar"}
              className="size-3.5"
            />
            {customerStatusLabel(request.status)}
          </span>
          {request.priority === "high" && (
            <span className="rounded-full border border-red-200 bg-red-50 px-2.5 py-1 text-xs font-medium text-brand">
              High priority
            </span>
          )}
        </div>
        <Link
          to={href}
          state={{ from }}
          onClick={remember}
          className="block rounded focus-visible:outline-2 focus-visible:outline-brand"
        >
          <h3 className="text-xl leading-tight font-bold tracking-tight">
            {names.length ? names.join(" & ") : "Home service"}
            {names.length === 1 ? " service" : ""}
          </h3>
          <p className="mt-1 text-xs text-slate-600 sm:text-sm">
            {request.reference} · {request.city} · {request.itemCount}{" "}
            {request.itemCount === 1 ? "service" : "services"}
          </p>
        </Link>
        <div className="mt-3 flex flex-wrap gap-2">
          {request.services.map((service) => (
            <span
              key={service.id}
              className="inline-flex items-center gap-1.5 rounded-md border border-line bg-slate-50 px-2 py-1 text-xs"
            >
              <Icon
                name={services.find((item) => item.id === service.categoryId)?.icon ?? "tool"}
                className="size-4"
              />
              {service.categoryName}
            </span>
          ))}
        </div>
      </div>
      <div className="min-w-0 space-y-3">
        {!complete && !visit && (
          <ol aria-label={`Request stage: ${steps[stage]}`} className="flex py-2">
            {steps.map((label, index) => (
              <li
                key={label}
                aria-current={index === stage ? "step" : undefined}
                className="relative flex min-w-0 flex-1 flex-col items-center gap-2 text-center"
              >
                {index < steps.length - 1 && (
                  <span
                    aria-hidden="true"
                    className={`absolute top-2.5 left-1/2 h-0.5 w-full ${index < stage ? "bg-amber-600" : "bg-slate-200"}`}
                  />
                )}
                <span
                  aria-hidden="true"
                  className={`relative z-10 flex size-5 items-center justify-center rounded-full border-2 ${index < stage ? "border-amber-600 bg-amber-600 text-white" : index === stage ? "border-amber-600 bg-white text-amber-600" : "border-slate-300 bg-white"}`}
                >
                  {index < stage ? (
                    <Icon name="check" className="size-3" />
                  ) : index === stage ? (
                    <span className="size-2.5 rounded-full bg-amber-600" />
                  ) : null}
                </span>
                <span
                  className={`text-[10px] sm:text-[11px] ${index === stage ? "font-semibold text-amber-700" : "text-slate-600"}`}
                >
                  {label}
                </span>
              </li>
            ))}
          </ol>
        )}
        {visit && !complete ? (
          <Link
            to={visit.id ? `/customer/appointments/${visit.id}` : "/customer/appointments"}
            className="flex items-center gap-3 rounded-lg bg-blue-50 p-3 text-blue-950"
          >
            <Icon name="calendar" className="size-6 text-blue-800" />
            <span className="min-w-0 flex-1 text-xs">
              <strong className="block text-sm">Upcoming visit</strong>
              {inspectionDateLabel(visit.inspectionDate)}
            </span>
            <span className="hidden items-center gap-1 border-l border-blue-200 pl-3 text-xs font-semibold sm:inline-flex">
              View appointment <Icon name="arrow" className="size-4" />
            </span>
          </Link>
        ) : (
          <div
            className={`flex items-start gap-2 rounded-lg px-3 py-2.5 text-xs ${complete ? "bg-green-50 text-green-900" : "bg-amber-50 text-amber-950"}`}
          >
            <Icon name={complete ? "check" : "clock"} className="size-4" />
            <span>{complete ? "All work completed." : customerStage(request.status)[1]}</span>
          </div>
        )}
        <Link
          to={href}
          state={{ from }}
          onClick={remember}
          className="flex w-fit ml-auto items-center gap-1.5 rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-brand/90"
        >
          {complete ? "View details" : "View progress"}
          <Icon name="arrow" className="size-4" />
        </Link>
      </div>
    </article>
  );
}
