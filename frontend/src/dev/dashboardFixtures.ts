import type { AuthUser, Role } from "@/services/auth";
import type { DirectoryPerson, ServiceRecord, WorkspaceData } from "@/types/dashboard";

// Development preview only. This module is loaded exclusively by the DEV-only route.
const people: DirectoryPerson[] = [
  {
    id: "sample-customer",
    fullName: "Avery Brooks",
    email: "avery@example.test",
    phone: "+1 210 555 0104",
    role: "customer",
    status: "active",
  },
  {
    id: "sample-customer-2",
    fullName: "Jordan Ellis",
    email: "jordan@example.test",
    phone: "+1 512 555 0116",
    role: "customer",
    status: "active",
  },
  {
    id: "sample-technician",
    fullName: "Marcus Reed",
    email: "marcus@example.test",
    phone: "+1 210 555 0120",
    role: "technician",
    status: "active",
    technicianStatus: "verified",
  },
  {
    id: "sample-technician-2",
    fullName: "Taylor Morgan",
    email: "taylor@example.test",
    phone: "+1 512 555 0108",
    role: "technician",
    status: "active",
    technicianStatus: "unverified",
  },
  {
    id: "sample-staff",
    fullName: "Elena Parker",
    email: "elena@example.test",
    phone: "+1 512 555 0131",
    role: "staff",
    status: "active",
  },
  {
    id: "sample-admin",
    fullName: "Cameron Hayes",
    email: "cameron@example.test",
    phone: "+1 512 555 0142",
    role: "admin",
    status: "active",
  },
];
const records: ServiceRecord[] = [
  {
    id: "AV-1042",
    title: "Kitchen faucet leaking",
    category: "Plumbing",
    status: "Awaiting approval",
    customer: "Avery Brooks",
    technician: "Marcus Reed",
    address: "120 Example Lane",
    city: "San Antonio",
    description:
      "The kitchen faucet drips after it is turned off. Water collects around the base of the handle.",
    createdAt: "2026-11-01T09:00:00-06:00",
    appointment: null,
    inspection:
      "The faucet cartridge is worn. Replace the cartridge and check the supply connections for leaks.",
    parts: ["Compatible replacement faucet cartridge", "Replacement O-ring set"],
    estimate: {
      reference: "EST-1042",
      revision: 1,
      labor: 145,
      notes:
        "Replace the customer-supplied cartridge and O-rings, test for leaks, and confirm normal operation.",
    },
    completion: null,
    internalNote: "Confirm the cartridge model with the customer before they purchase parts.",
  },
  {
    id: "AV-1048",
    title: "AC not cooling evenly",
    category: "Heating & Cooling",
    status: "Inspection scheduled",
    customer: "Avery Brooks",
    technician: "Marcus Reed",
    address: "120 Example Lane",
    city: "San Antonio",
    description:
      "The upstairs rooms stay warm while the downstairs cools normally. Please inspect the airflow and thermostat settings.",
    createdAt: "2026-11-02T10:15:00-06:00",
    appointment: { startsAt: "2026-11-05T09:00:00-06:00", kind: "Inspection" },
    inspection: null,
    parts: [],
    estimate: null,
    completion: null,
    internalNote: "Customer is available in the morning. Confirm access before the visit.",
  },
  {
    id: "AV-1036",
    title: "Bedroom door alignment",
    category: "Handyman & Repairs",
    status: "Closed",
    customer: "Avery Brooks",
    technician: "Marcus Reed",
    address: "120 Example Lane",
    city: "San Antonio",
    description:
      "The bedroom door catches on the frame and does not close without lifting the handle.",
    createdAt: "2026-10-22T11:00:00-05:00",
    appointment: null,
    inspection: "Hinge screws were loose and the top hinge needed adjustment.",
    parts: [],
    estimate: {
      reference: "EST-1036",
      revision: 1,
      labor: 85,
      notes: "Adjust hinges and strike plate, then test the door swing and latch.",
    },
    completion:
      "Hinges secured, strike plate adjusted, and the door opens and closes smoothly. Staff reviewed the report and closed the request.",
    internalNote: "Completion review finished. No follow-up required.",
  },
  {
    id: "AV-1051",
    title: "Hallway light flickering",
    category: "Electrical",
    status: "Under review",
    customer: "Jordan Ellis",
    technician: null,
    address: "45 Sample Court",
    city: "Round Rock",
    description:
      "The hallway ceiling fixture flickers even after replacing the bulb. Please arrange an inspection.",
    createdAt: "2026-11-03T14:20:00-06:00",
    appointment: null,
    inspection: null,
    parts: [],
    estimate: null,
    completion: null,
    internalNote: "Review the description and assign an appropriately verified technician.",
  },
  {
    id: "AV-1045",
    title: "Dishwasher drainage issue",
    category: "Appliance Repair",
    status: "Repair scheduled",
    customer: "Jordan Ellis",
    technician: "Marcus Reed",
    address: "45 Sample Court",
    city: "Round Rock",
    description: "Water remains at the bottom of the dishwasher after each cycle.",
    createdAt: "2026-10-30T08:30:00-05:00",
    appointment: { startsAt: "2026-11-06T13:00:00-06:00", kind: "Repair" },
    inspection:
      "Drain pump is worn. Customer has approved labor and confirmed the replacement pump is at the property.",
    parts: ["Model-compatible dishwasher drain pump"],
    estimate: {
      reference: "EST-1045",
      revision: 1,
      labor: 180,
      notes: "Replace the customer-supplied drain pump and run a test cycle.",
    },
    completion: null,
    internalNote: "Parts readiness confirmed before scheduling the return visit.",
  },
  {
    id: "AV-1040",
    title: "Loose gutter section",
    category: "Roofing & Gutters",
    status: "Awaiting verification",
    customer: "Jordan Ellis",
    technician: "Marcus Reed",
    address: "45 Sample Court",
    city: "Round Rock",
    description: "A section of gutter has pulled away from the fascia near the garage.",
    createdAt: "2026-10-28T10:00:00-05:00",
    appointment: null,
    inspection: "Two gutter hangers need replacement. Fascia is sound.",
    parts: ["Two compatible gutter hangers"],
    estimate: {
      reference: "EST-1040",
      revision: 1,
      labor: 120,
      notes: "Replace two hangers, secure the gutter, and check drainage.",
    },
    completion:
      "Replaced both hangers and checked the gutter alignment. Water flows correctly toward the downspout.",
    internalNote: "Review the technician’s completion report before closing the ticket.",
  },
];

export function previewWorkspace(
  role: Role,
  unverified = false,
): { user: AuthUser; data: WorkspaceData } {
  const person = people.find((item) => item.role === role)!;
  const user: AuthUser = {
    id: person.id,
    fullName: person.fullName,
    email: person.email,
    phone: person.phone,
    role,
    avatarUrl: null,
    emailVerified: true,
    ...(role === "technician" ? { technicianStatus: unverified ? "unverified" : "verified" } : {}),
  };
  const requests =
    role === "customer"
      ? records.filter((record) => record.customer === user.fullName)
      : role === "technician"
        ? unverified
          ? []
          : records.filter((record) => record.technician === user.fullName)
        : records;
  return {
    user,
    data: { requests, people: role === "staff" || role === "admin" ? people : [], preview: true },
  };
}
