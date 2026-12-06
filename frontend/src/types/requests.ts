export type RequestPriority = "low" | "normal" | "high";
export type ServiceCategory = { id: string; name: string };
export type RequestSubmission = {
  submissionKey: string;
  categoryIds: string[];
  description: string;
  streetAddress: string;
  city: string;
  postalCode: string;
  location: { latitude: number; longitude: number; accuracyMeters?: number };
  preferredTiming: "soon" | "this_week" | "planning" | null;
  priority: RequestPriority;
  attachments: { uploadIntentId: string }[];
};
export type SavedRequestSummary = {
  id: string;
  reference: string;
  status:
    | "submitted"
    | "under_review"
    | "assigned"
    | "inspection_scheduled"
    | "inspection_review"
    | "ready_for_estimate"
    | "awaiting_approval"
    | "estimate_changes_requested"
    | "awaiting_parts"
    | "ready_for_repair"
    | "repair_in_progress"
    | "completion_review"
    | "closed"
    | "awaiting_customer_confirmation"
    | "completion_issue_reported"
    | "ready_to_close";
  priority: RequestPriority;
  version: number;
  city: string;
  createdAt: string;
  itemCount: number;
  services: { id: string; categoryId: string; categoryName: string }[];
  nextVisit?: { inspectionDate: string; id?: string };
};
export type SavedRequest = Omit<SavedRequestSummary, "services" | "itemCount"> & {
  description: string;
  streetAddress: string;
  stateCode: string;
  countryCode: string;
  postalCode: string;
  updatedAt: string;
  location: { latitude: number; longitude: number; accuracyMeters: number | null };
  preferredTiming: "soon" | "this_week" | "planning" | null;
  customer?: {
    fullName: string;
    email?: string;
    phone: string | null;
    secondaryPhone?: string | null;
  };
  assignments?: import("./assignments").Assignment[];
  items: {
    id: string;
    categoryId: string;
    categoryName: string;
    inspectionRequired?: boolean;
    workStartedAt?: string | null;
  }[];
  attachments: {
    id: string;
    requestItemId: string | null;
    filename: string;
    kind: "image" | "video";
    mimeType: string;
    sizeBytes: number;
    contentUrl: string;
  }[];
  events: {
    actorName?: string;
    actorAvatarUrl?: string | null;
    id: string;
    type: string;
    status: string;
    priority: RequestPriority;
    createdAt: string;
  }[];
};
export type RequestCounts = {
  analytics?: RequestAnalytics;
  total: number;
  submitted: number;
  underReview: number;
  highPriority: number;
  completed?: number;
  scheduled?: number;
  reviewing?: number;
  nextVisit?: { id: string; requestId: string; inspectionDate: string; services: string[] } | null;
};
export type RequestAnalytics = {
  recentActivity: {
    id: string;
    requestId: string;
    actorName: string;
    actorAvatarUrl: string | null;
    type: string;
    createdAt: string;
  }[];
  days: number;
  timezone: string;
  services: { id: string; name: string; count: number }[];
  trend: { date: string; created: number; closed: number }[];
};
export type Catalogue = {
  services: ServiceCategory[];
  limits: {
    maxItems: number;
    maxAttachments: number;
    imageBytes: number;
    videoBytes: number;
    totalBytes: number;
  };
};
