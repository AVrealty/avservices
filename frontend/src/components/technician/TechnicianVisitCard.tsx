import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api, errorMessage } from "@/services/auth";
import type { Appointment } from "@/types/assignments";
import type { SavedRequest } from "@/types/requests";
import { Icon } from "@/components/common/Icon";
import { inspectionDateLabel } from "@/utils/inspectionDate";

export function TechnicianVisitCard({ visit, from }: { visit: Appointment; from: string }) {
  const [result, setResult] = useState<{ request?: SavedRequest; error?: string }>({});
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let active = true;
    api<{ request: SavedRequest }>(`/technician/jobs/${visit.requestId}`)
      .then((data) => {
        if (!data.request || data.request.id !== visit.requestId)
          throw new Error("Request details could not be loaded.");
        if (active) setResult({ request: data.request });
      })
      .catch((error) => {
        if (active) setResult({ error: errorMessage(error) });
      });
    return () => {
      active = false;
    };
  }, [visit.requestId, retry]);
  const request = result.request;
  return (
    <section
      aria-label="Selected service request"
      className="min-w-0 overflow-hidden rounded-2xl border border-line bg-white xl:sticky xl:top-28"
    >
      <div className="flex flex-col">
        <header className="border-b border-line p-5">
          <div>
            <p className="text-sm">
              {visit.reference} · {inspectionDateLabel(visit.inspectionDate)}
            </p>
            <h2 className="mt-2 break-words text-xl">
              {visit.services?.join(" & ") || "Service visit"}
            </h2>
          </div>
        </header>
        <div className="min-w-0 space-y-5 p-5 text-sm" aria-live="polite">
          {!request && !result.error && <p role="status">Loading request details…</p>}
          {result.error && (
            <div role="alert">
              <p>{result.error}</p>
              <button
                type="button"
                className="mt-3 font-semibold text-brand underline"
                onClick={() => {
                  setResult({});
                  setRetry((value) => value + 1);
                }}
              >
                Try again
              </button>
            </div>
          )}
          {request && (
            <>
              {!visit.services?.length && (
                <section>
                  <h3 className="text-lg">Services</h3>
                  <ul className="mt-3 flex flex-wrap gap-2">
                    {request.items.map((item) => (
                      <li key={item.id} className="rounded-lg bg-slate-100 px-3 py-2 text-sm">
                        {item.categoryName}
                      </li>
                    ))}
                  </ul>
                </section>
              )}
              <section>
                <h3 className="text-lg">Service location</h3>
                <p className="mt-3 break-words">
                  {request.streetAddress}
                  <br />
                  {request.city}, {request.stateCode} {request.postalCode}
                </p>
                <a
                  className="mt-3 inline-flex min-h-11 items-center font-medium text-brand underline"
                  href={`https://www.openstreetmap.org/?mlat=${request.location.latitude}&mlon=${request.location.longitude}#map=18/${request.location.latitude}/${request.location.longitude}`}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  View property pin
                </a>
              </section>
              <section className="border-t border-line pt-6">
                <h3 className="text-lg">Customer contact</h3>
                <p className="mt-3 font-medium text-navy">
                  {request.customer?.fullName ?? "Contact unavailable"}
                </p>
                <dl className="mt-4 space-y-4">
                  {[
                    { label: "Primary phone", value: request.customer?.phone, scheme: "tel:" },
                    {
                      label: "Secondary phone",
                      value: request.customer?.secondaryPhone,
                      scheme: "tel:",
                    },
                    { label: "Email address", value: request.customer?.email, scheme: "mailto:" },
                  ].map((contact) => (
                    <div key={contact.label}>
                      <dt className="text-sm text-muted">{contact.label}</dt>
                      <dd className="mt-1 break-words">
                        {contact.value ? (
                          <a
                            href={`${contact.scheme}${contact.value}`}
                            className="inline-flex min-h-11 items-center font-medium text-brand underline"
                          >
                            {contact.value}
                          </a>
                        ) : (
                          "Not provided"
                        )}
                      </dd>
                    </div>
                  ))}
                </dl>
              </section>
            </>
          )}
        </div>
        <div className="border-t border-line bg-slate-50 p-5">
          <Link
            to={`/technician/jobs/${visit.requestId}`}
            state={{ from }}
            className="flex min-h-12 items-center justify-between gap-3 rounded-lg bg-brand px-4 py-3 text-sm font-semibold text-white hover:bg-brand-dark"
          >
            View request in detail
            <Icon name="arrow" className="size-5" />
          </Link>
        </div>
      </div>
    </section>
  );
}
