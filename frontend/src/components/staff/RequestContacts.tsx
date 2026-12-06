import type { SavedRequest } from "@/types/requests";
import { UserAvatar } from "@/components/dashboard/UserAvatar";
import { Icon } from "@/components/common/Icon";
import { inspectionDateLabel } from "@/utils/inspectionDate";

function ContactDetails({
  contact,
}: {
  contact: {
    fullName: string;
    avatarUrl?: string | null;
    email?: string | null;
    phone?: string | null;
    secondaryPhone?: string | null;
  };
}) {
  return (
    <div className="min-w-0">
      <div className="flex items-center gap-3">
        <UserAvatar name={contact.fullName} url={contact.avatarUrl} small />
        <p className="min-w-0 break-words text-sm font-semibold text-navy">{contact.fullName}</p>
      </div>
      <dl className="mt-4 space-y-3 text-sm">
        <div>
          <dt className="text-xs text-muted">Email</dt>
          <dd className="mt-1 break-words">
            {contact.email ? (
              <a className="text-brand underline" href={`mailto:${contact.email}`}>
                {contact.email}
              </a>
            ) : (
              "Not provided"
            )}
          </dd>
        </div>
        <div>
          <dt className="text-xs text-muted">Contact number</dt>
          <dd className="mt-1">
            {contact.phone ? (
              <a className="text-brand underline" href={`tel:${contact.phone}`}>
                {contact.phone}
              </a>
            ) : (
              "Not provided"
            )}
          </dd>
        </div>
        {contact.secondaryPhone && (
          <div>
            <dt className="text-xs text-muted">Secondary contact number</dt>
            <dd className="mt-1">
              <a className="text-brand underline" href={`tel:${contact.secondaryPhone}`}>
                {contact.secondaryPhone}
              </a>
            </dd>
          </div>
        )}
      </dl>
    </div>
  );
}

export function RequestContacts({ request }: { request: SavedRequest }) {
  const assignments = (request.assignments ?? []).filter(
    (assignment) => assignment.status === "active",
  );
  const history = (request.assignments ?? []).filter((assignment) => assignment.status === "ended");
  return (
    <>
      <section className="rounded-xl border border-line bg-white p-6">
        <h2 className="mb-5 flex items-center gap-2 text-lg">
          <Icon name="user" className="size-5 text-brand" />
          Customer contact
        </h2>
        {request.customer ? (
          <ContactDetails contact={request.customer} />
        ) : (
          <p className="text-sm text-muted">Customer contact is unavailable.</p>
        )}
      </section>
      <section className="rounded-xl border border-line bg-white p-6">
        <h2 className="mb-5 text-lg">Assigned technician</h2>
        {!assignments.length && (
          <p className="text-sm text-muted">No technician has been assigned yet.</p>
        )}
        <div className="space-y-5">
          {assignments.map((assignment) => (
            <article
              key={assignment.id}
              className="border-b border-line pb-5 last:border-0 last:pb-0"
            >
              <ContactDetails contact={assignment.technician} />
              <ul
                className="mt-4 flex flex-wrap gap-2"
                aria-label={`Services assigned to ${assignment.technician.fullName}`}
              >
                {assignment.services
                  .filter((service) => !service.releasedAt)
                  .map((service) => (
                    <li key={service.id} className="rounded bg-paper px-2 py-1 text-xs">
                      {service.categoryName}
                    </li>
                  ))}
              </ul>
              {assignment.appointments.map((visit) => (
                <p key={visit.id} className="mt-3 text-xs text-muted">
                  {visit.status === "cancelled" ? "Cancelled visit" : "Visit date"}:{" "}
                  {inspectionDateLabel(visit.inspectionDate)}
                </p>
              ))}
            </article>
          ))}
        </div>
        {history.length > 0 && (
          <details className="mt-5 border-t border-line pt-4">
            <summary className="cursor-pointer text-sm font-medium">
              Recent assignment history
            </summary>
            <ul className="mt-3 space-y-3 text-sm">
              {history.map((assignment) => (
                <li key={assignment.id}>
                  <p className="font-medium text-navy">{assignment.technician.fullName}</p>
                  <p className="mt-1 text-xs">
                    Ended · {assignment.services.map((service) => service.categoryName).join(", ")}
                  </p>
                </li>
              ))}
            </ul>
          </details>
        )}
      </section>
    </>
  );
}
