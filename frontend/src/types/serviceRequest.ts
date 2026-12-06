export type AttachmentKind = "image" | "video";

export interface ServiceLocation {
  latitude: number;
  longitude: number;
  accuracyMeters?: number;
}

export interface RequestAttachment {
  id: string;
  file: File;
  kind: AttachmentKind;
  uploadIntentId?: string;
  uploadReady?: boolean;
}

export interface ServiceRequestDraft {
  submissionKey: string;
  categoryIds: string[];
  description: string;
  priority: import("./requests").RequestPriority;
  pendingSubmission?: import("./requests").RequestSubmission;
  address: string;
  city: string;
  postalCode: string;
  location: ServiceLocation | null;
  timing: string;
  attachments: RequestAttachment[];
}
