export type Appointment = {
  assignmentStatus: "active" | "ended";
  id: string;
  assignmentId: string;
  requestId: string;
  reference: string;
  city: string;
  technicianName: string;
  inspectionDate: string;
  status: "scheduled" | "cancelled";
  version: number;
  requestVersion: number;
  requestStatus?: import("./requests").SavedRequest["status"];
  canManage?: boolean;
  services?: string[];
};
export type Assignment = {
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
  appointments: Appointment[];
};
export type Technician = {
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
