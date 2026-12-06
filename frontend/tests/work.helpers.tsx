import { MemoryRouter } from "react-router-dom";
import { render } from "@testing-library/react";
import { vi } from "vitest";
import { DashboardSessionContext } from "../src/components/dashboard/dashboardSessionContext";
import type { Role, Session } from "../src/services/auth";
import type { SavedRequest } from "../src/types/requests";
import type { ServiceWork, WorkEstimate, WorkReport } from "../src/types/work";
import type { ReactNode } from "react";

export const savedRequest: SavedRequest = {
  id: "request-1",
  reference: "AV-000123",
  version: 2,
  status: "inspection_scheduled",
  priority: "normal",
  city: "San Antonio",
  streetAddress: "123 Example St",
  stateCode: "TX",
  countryCode: "US",
  postalCode: "78253",
  createdAt: "2026-11-03T10:00:00Z",
  updatedAt: "2026-11-03T10:00:00Z",
  description: "Fix the refrigerator.",
  location: { latitude: 29.4, longitude: -98.5, accuracyMeters: null },
  preferredTiming: null,
  items: [{ id: "item-1", categoryId: "appliances", categoryName: "Appliance Repair" }],
  attachments: [],
  events: [],
};
export const work: ServiceWork = {
  viewerId: "viewer",
  requestId: savedRequest.id,
  version: 2,
  status: "inspection_scheduled",
  inspectionReady: false,
  completionReady: false,
  currentEstimateId: null,
  assignments: [
    {
      id: "group-1",
      technicianName: "Alex Technician",
      services: [{ id: "item-1", name: "Appliance Repair" }],
      appointments: [{ id: "visit-1", inspectionDate: "2026-11-03" }],
    },
  ],
  reports: [],
  estimates: [],
};
export const report: WorkReport = {
  id: "report-1",
  assignmentId: "group-1",
  appointmentId: "visit-1",
  kind: "inspection",
  revision: 1,
  version: 1,
  status: "submitted",
  outcome: "completed",
  actualDate: "2026-11-03",
  findings: "The compressor has failed.",
  recommendations: "Replace the compressor.",
  parts: "Compressor",
  authorName: "Alex Technician",
  services: work.assignments[0].services,
  reviewNote: null,
  reviewedAt: null,
  submittedAt: "2026-11-03T10:00:00Z",
  attachments: [],
};
export const estimate: WorkEstimate = {
  id: "estimate-1",
  revision: 1,
  version: 2,
  status: "sent",
  scope: "Replace the compressor.",
  notes: "Please provide the listed part.",
  sentAt: "2026-11-03T10:00:00Z",
  decidedAt: null,
  totalCents: 25000,
  currency: "USD",
  items: [{ description: "Labor", quantity: 2, unitCents: 12500 }],
  parts: [{ description: "Compatible compressor", quantity: 1 }],
};
export const response = (body: unknown, status = 200) =>
  ({ ok: status < 400, status, json: async () => body }) as Response;
export function session(role: Role): Session {
  return {
    user: {
      id: "viewer",
      fullName: "Viewer",
      email: "viewer@example.test",
      phone: null,
      avatarUrl: null,
      role,
      emailVerified: true,
      technicianStatus: "verified",
    },
    csrfToken: "work-csrf",
    dashboardPath: `/${role}/dashboard`,
  };
}
export function mount(role: Role, children: ReactNode, path = "/") {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <DashboardSessionContext.Provider
        value={{
          session: session(role),
          staffVersion: 0,
          refreshStaff: vi.fn(),
          updateProfile: vi.fn(),
        }}
      >
        {children}
      </DashboardSessionContext.Provider>
    </MemoryRouter>,
  );
}
