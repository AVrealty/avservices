import type { SavedRequest } from "./requests";

export type WorkFile = {
  id: string;
  filename: string;
  kind: "image" | "video";
  mimeType: string;
  sizeBytes: number;
  contentUrl: string;
  uploadIntentId?: string;
  customerVisible?: boolean;
};
export type WorkReport = {
  id: string;
  assignmentId: string;
  appointmentId: string | null;
  kind: "inspection" | "completion";
  revision: number;
  version: number;
  status: "draft" | "submitted" | "accepted" | "changes_requested";
  outcome: "completed" | "unable";
  actualDate: string;
  findings: string;
  recommendations: string;
  parts: string;
  reviewNote: string | null;
  customerSummary?: string | null;
  canReview?: boolean;
  customerResponses?: {
    requestItemId: string;
    decision: string;
    note: string;
    createdAt: string;
  }[];
  reviewedAt: string | null;
  submittedAt: string | null;
  authorName: string;
  services: { id: string; name: string }[];
  attachments: WorkFile[];
};
export type WorkEstimate = {
  id: string;
  revision: number;
  version: number;
  status: "draft" | "sent" | "accepted" | "changes_requested" | "superseded";
  scope: string;
  notes: string;
  sentAt: string | null;
  decidedAt: string | null;
  decisionNote?: string | null;
  currency?: string;
  totalCents?: number;
  items?: { description: string; quantity: number; unitCents: number }[];
  parts: {
    id?: string;
    description: string;
    quantity: number;
    requestItemId?: string | null;
    ready?: boolean;
  }[];
};
export type WorkAssignment = {
  id: string;
  technicianName: string;
  services: { id: string; name: string }[];
  appointments: { id: string; inspectionDate: string }[];
};
export type ServiceWork = {
  viewerId: string;
  requestId: string;
  version: number;
  status: SavedRequest["status"];
  inspectionReady: boolean;
  completionReady: boolean;
  customerConfirmed?: boolean;
  servicePlanEditable?: boolean;
  services?: WorkServiceItem[];
  completions?: CustomerCompletion[];
  currentEstimateId: string | null;
  assignments: WorkAssignment[];
  reports: WorkReport[];
  estimates: WorkEstimate[];
};
export type WorkServiceItem = {
  id: string;
  name: string;
  inspectionRequired: boolean;
  inspectionComplete?: boolean;
  assigned: boolean;
  workStarted: boolean;
  partsReady: boolean;
  completionStatus: string | null;
  customerDecision: string | null;
  customerNote: string | null;
  canStart: boolean;
  canReport: boolean;
};
export type CustomerCompletion = {
  id: string;
  version: number;
  revision: number;
  actualDate: string;
  summary: string;
  services: { id: string; name: string; decision: string | null; note: string | null }[];
  attachments: Pick<WorkFile, "id" | "filename" | "kind" | "contentUrl">[];
};
export type WorkResult = {
  work: ServiceWork;
  request: SavedRequest;
  replayed: boolean;
  message: string;
};
export type WorkOperation = {
  run: (command?: Record<string, unknown>) => Promise<unknown>;
  locked: boolean;
  busy: boolean;
  uncertain: boolean;
  error: string;
  success: string;
};
export const money = (cents: number) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(cents / 100);
