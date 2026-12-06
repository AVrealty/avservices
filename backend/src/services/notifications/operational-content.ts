import { and, eq, isNull } from "drizzle-orm";
import type { Database } from "../../db/index.js";
import {
  notificationOutbox,
  serviceRequests,
  serviceRequestEvents,
  serviceAssignments,
  serviceAppointments,
  users,
  serviceRequestItems,
  serviceCategories,
  serviceAssignmentItems,
} from "../../db/schema/index.js";
import type { RequestMail } from "./outbox.types.js";

export async function operationalContent(
  db: Database,
  job: typeof notificationOutbox.$inferSelect,
): Promise<Partial<RequestMail> | null> {
  const [request] = await db
    .select()
    .from(serviceRequests)
    .where(eq(serviceRequests.id, job.requestId));
  if (!request) return null;
  const [recipient] = await db.select().from(users).where(eq(users.email, job.recipientEmail));
  // Additional operations inboxes receive only the new-request email, never SMS or contact details.
  if (!recipient) {
    return job.kind === "staff_new_request" && job.channel !== "sms"
      ? { title: "New service request", description: "A new service request is ready for review." }
      : null;
  }
  if (recipient.accountStatus !== "active") return null;
  if (
    job.kind.startsWith("customer_") &&
    (recipient.id !== request.customerId || recipient.role !== "customer")
  )
    return null;
  if (job.kind.startsWith("staff_") && recipient.role !== "staff") return null;
  const [customer] = await db.select().from(users).where(eq(users.id, request.customerId));
  if (!customer) return null;
  const facts = [
    {
      label: "Address",
      value: `${request.streetAddress}, ${request.city}, ${request.stateCode} ${request.postalCode}`,
    },
  ];
  if (job.kind === "staff_new_request") {
    const services = await db
      .select({ name: serviceCategories.name })
      .from(serviceRequestItems)
      .innerJoin(serviceCategories, eq(serviceCategories.id, serviceRequestItems.categoryId))
      .where(eq(serviceRequestItems.requestId, request.id));
    return {
      title: "New service request",
      description: "A customer submitted a service request. Please review and take action.",
      facts: [
        { label: "Customer", value: customer.fullName },
        { label: "Services", value: services.map((service) => service.name).join(", ") },
        ...facts,
      ],
    };
  }
  if (!job.eventId) return null;
  const [event] = await db
    .select()
    .from(serviceRequestEvents)
    .where(eq(serviceRequestEvents.id, job.eventId));
  if (!event) return null;
  if (
    job.kind === "customer_appointment" &&
    !event.appointmentId &&
    Number(event.details?.cancelledAppointments) > 0
  ) {
    return {
      title: "Your visits were cancelled",
      description:
        "The technician assignment changed and its scheduled visits were cancelled. Our team will arrange the next visit.",
      facts,
    };
  }
  if (job.kind === "technician_assignment_ended") {
    return {
      title: "Your assignment has ended",
      description:
        "You are no longer assigned to these services. Check your dashboard for your current assignments.",
      path: "/technician/jobs",
    };
  }
  const [assignment] = event.assignmentId
    ? await db
        .select()
        .from(serviceAssignments)
        .where(eq(serviceAssignments.id, event.assignmentId))
    : [];
  if (!assignment || assignment.requestId !== request.id) return null;
  const cancelled = event.eventType === "appointment_cancelled";
  if (assignment.status !== "active" && !cancelled) return null;
  const services = await db
    .select({ name: serviceCategories.name })
    .from(serviceAssignmentItems)
    .innerJoin(
      serviceRequestItems,
      eq(serviceRequestItems.id, serviceAssignmentItems.requestItemId),
    )
    .innerJoin(serviceCategories, eq(serviceCategories.id, serviceRequestItems.categoryId))
    .where(
      and(
        eq(serviceAssignmentItems.assignmentId, assignment.id),
        isNull(serviceAssignmentItems.releasedAt),
      ),
    );
  if (services.length)
    facts.push({ label: "Services", value: services.map((service) => service.name).join(", ") });
  const [technician] = await db.select().from(users).where(eq(users.id, assignment.technicianId));
  if (!technician || technician.accountStatus !== "active") return null;
  const contact = job.kind.startsWith("technician_") ? customer : technician;
  facts.push({ label: "Contact", value: contact.fullName });
  if (contact.phone) facts.push({ label: "Phone", value: contact.phone });
  facts.push({ label: "Email", value: contact.email });
  if (job.kind.includes("appointment") || job.kind.endsWith("visit_reminder")) {
    const [visit] = event.appointmentId
      ? await db
          .select()
          .from(serviceAppointments)
          .where(eq(serviceAppointments.id, event.appointmentId))
      : [];
    if (!visit) return null;
    const timezone = visit.timezone ?? "America/Chicago";
    const date = visit.startsAt
      ? `${new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeStyle: "short", timeZone: timezone }).format(visit.startsAt)} (${timezone})`
      : (visit.inspectionDate ?? "See request for visit details");
    facts.unshift({ label: "Visit", value: date });
    return {
      title: cancelled
        ? "Your visit was cancelled"
        : event.eventType === "appointment_rescheduled"
          ? "Your visit was rescheduled"
          : "Your visit is scheduled",
      description: cancelled
        ? "Please check the request for the next service steps."
        : "Review your visit details and contact information below.",
      facts,
    };
  }
  return {
    title: "Technician assignment confirmed",
    description: "Your service assignment and contact details are below.",
    facts,
  };
}
