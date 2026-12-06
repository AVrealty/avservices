import type { SavedRequestSummary } from "./requests";
import type { CustomerCompletion, WorkEstimate, WorkServiceItem } from "./work";

export type CustomerOverview = Pick<
  SavedRequestSummary,
  "id" | "reference" | "status" | "version" | "priority" | "city" | "createdAt"
> & {
  viewerId: string;
  updatedAt: string;
  services: WorkServiceItem[];
  assignments: {
    id: string;
    name: string;
    avatarUrl: string | null;
    services: string[];
    email?: string | null;
    phone?: string | null;
    secondaryPhone?: string | null;
  }[];
  nextVisit: { id: string; inspectionDate: string; technicianName: string } | null;
  currentEstimate: Pick<
    WorkEstimate,
    "id" | "version" | "revision" | "status" | "totalCents" | "currency" | "parts"
  > | null;
  completions: CustomerCompletion[];
};
export type CustomerEstimate = {
  viewerId: string;
  requestId: string;
  reference: string;
  version: number;
  status: CustomerOverview["status"];
  currentEstimateId: string | null;
  services: { id: string; name: string }[];
  estimate: WorkEstimate;
};
export type CustomerAppointment = {
  viewerId: string;
  id: string;
  requestId: string;
  reference: string;
  status: "scheduled" | "cancelled";
  requestStatus: CustomerOverview["status"];
  assignmentStatus: "active" | "ended";
  inspectionDate: string;
  technician: { name: string; avatarUrl: string | null; phone: string | null; email: string };
  services: { id: string; name: string }[];
  address: {
    streetAddress: string;
    city: string;
    stateCode: string;
    postalCode: string;
    latitude: number;
    longitude: number;
  };
};
export type CustomerEvent = {
  id: string;
  version: number;
  type: string;
  status: string;
  createdAt: string;
  reportKind: "inspection" | "completion" | null;
  actor: { name: string; role: string; avatarUrl: string | null; isYou: boolean };
};
export type CustomerActionResult = {
  overview: CustomerOverview;
  replayed: boolean;
  message: string;
};
