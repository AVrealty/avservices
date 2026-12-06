import type { AuthUser, Role } from "@/services/auth";

export type RequestStatus =
  | "Under review"
  | "Inspection scheduled"
  | "Awaiting approval"
  | "Waiting for parts"
  | "Repair scheduled"
  | "Awaiting verification"
  | "Closed";
export type ServiceRecord = {
  id: string;
  title: string;
  category: string;
  status: RequestStatus;
  customer: string;
  technician: string | null;
  address: string;
  city: string;
  description: string;
  createdAt: string;
  appointment: { startsAt: string; kind: "Inspection" | "Repair" } | null;
  inspection: string | null;
  parts: string[];
  estimate: { reference: string; revision: number; labor: number; notes: string } | null;
  completion: string | null;
  internalNote: string;
};
export type DirectoryPerson = {
  id: string;
  fullName: string;
  email: string;
  phone: string;
  role: Role;
  status: "active" | "suspended";
  technicianStatus?: "unverified" | "verified";
};
export type WorkspaceData = {
  requests: ServiceRecord[];
  people: DirectoryPerson[];
  preview: boolean;
};
export type WorkspaceProps = { user: AuthUser; basePath: string; data: WorkspaceData };
