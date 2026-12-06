import type { Principal } from "../auth/auth.types.js";
import type { serviceRequests, serviceAssignments } from "../../db/schema/index.js";

export type Action = "assign" | "reassign" | "end" | "schedule" | "reschedule" | "cancel";
export type MutationInput = {
  operationKey: string;
  expectedRequestVersion: number;
  expectedVersion?: number;
  technicianId?: string;
  requestItemIds?: string[];
  inspectionDate?: string;
};
export type AssignmentView = {
  id: string;
  requestId: string;
  reference: string;
  city: string;
  status: "active" | "ended";
  version: number;
  createdAt: string;
  endedAt: string | null;
  technician: {
    id?: string;
    fullName: string;
    avatarUrl: string | null;
    eligible?: boolean;
    phone?: string | null;
    secondaryPhone?: string | null;
    email?: string | null;
  };
  services: { id: string; categoryName: string; releasedAt: string | null }[];
  appointments: AppointmentView[];
};
export type AppointmentView = {
  id: string;
  assignmentId: string;
  assignmentStatus: "active" | "ended";
  requestId: string;
  reference: string;
  city: string;
  technicianName: string;
  inspectionDate: string;
  status: "scheduled" | "cancelled";
  version: number;
  requestVersion: number;
  requestStatus?: typeof serviceRequests.$inferSelect.status;
  canManage?: boolean;
  services?: string[];
};
export type TechnicianView = {
  id: string;
  fullName: string;
  avatarUrl: string | null;
  eligible: boolean;
  accountStatus: string;
  verificationStatus: string | null;
  activeAssignments: number;
  upcomingVisits: number;
  profile?: {
    email: string;
    phone: string | null;
    secondaryPhone: string | null;
    completedRequests: number;
    nextVisits: {
      id: string;
      requestId: string;
      reference: string;
      city: string;
      inspectionDate: string;
    }[];
  };
};
export type DirectoryFilters = {
  technicianId?: string;
  search: string;
  page: number;
  limit: number;
  eligibleOnly: boolean;
  includeDetails?: boolean;
};
export type AppointmentFilters = {
  from: string;
  to: string;
  technicianId?: string;
  page: number;
  limit: number;
};
export type AssignmentFilters = {
  page: number;
  limit: number;
  search: string;
  technicianId?: string;
  status?: "active" | "ended";
};
export interface AssignmentsRepository {
  mutate(
    principal: Principal,
    action: Action,
    targetId: string,
    input: MutationInput,
    hash: string,
    now: Date,
  ): Promise<{ requestId: string; replayed: boolean }>;
  forRequest(principal: Principal, requestId: string): Promise<AssignmentView[]>;
  directory(
    filters: DirectoryFilters,
    now: Date,
  ): Promise<{ technicians: TechnicianView[]; hasMore: boolean }>;
  appointments(
    principal: Principal,
    filters: AppointmentFilters,
  ): Promise<{ appointments: AppointmentView[]; hasMore: boolean }>;
  assignments(
    principal: Principal,
    filters: AssignmentFilters,
  ): Promise<{ assignments: AssignmentView[]; hasMore: boolean }>;
  jobSummary(
    principal: Principal,
    now: Date,
  ): Promise<{ total: number; upcomingVisits: number; highPriority: number }>;
}
export type AssignmentRow = typeof serviceAssignments.$inferSelect;
export type RequestRow = typeof serviceRequests.$inferSelect;
