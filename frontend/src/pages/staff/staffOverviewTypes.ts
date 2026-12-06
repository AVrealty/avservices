import type { SavedRequestSummary, RequestAnalytics } from "@/types/requests";

export type StaffQueueRequest = {
  id: string;
  reference: string;
  customer: string;
  status: SavedRequestSummary["status"];
  priority: string;
  createdAt: string;
  unassigned: boolean;
  services: string[];
};
export type StaffOverviewData = {
  trend: RequestAnalytics["trend"];
  scheduledVisits: { date: string; count: number }[];
  today: string;
  counts: { newRequests: number; unassigned: number; reports: number; todayVisits: number };
  queue: StaffQueueRequest[];
  recent: StaffQueueRequest[];
  activity: RequestAnalytics["recentActivity"];
  technicians: {
    id: string;
    fullName: string;
    count: number;
    avatarUrl: string | null;
    requests: { id: string; reference: string }[];
  }[];
};
