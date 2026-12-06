import type {
  serviceRequests,
  serviceRequestItems,
  serviceRequestEvents,
  serviceCategories,
  mediaAssets,
  mediaUploadIntents,
  serviceRequestAttachments,
} from "../../db/schema/index.js";
import type { Principal } from "../auth/auth.types.js";
import type { RequestInput, RequestFilters, UploadInput } from "./requests.validation.js";
import type { AssignmentView } from "../assignments/assignments.types.js";

export type RequestRow = typeof serviceRequests.$inferSelect;
export type RequestSummaryRow = Pick<
  RequestRow,
  "id" | "requestNumber" | "status" | "priority" | "version" | "createdAt" | "city"
>;
export type Intent = typeof mediaUploadIntents.$inferSelect;
export type Asset = typeof mediaAssets.$inferSelect;
export type Category = Pick<typeof serviceCategories.$inferSelect, "id" | "name">;
export type Item = typeof serviceRequestItems.$inferSelect & { categoryName: string };
export type Attachment = typeof serviceRequestAttachments.$inferSelect & {
  mimeType: string;
  sizeBytes: bigint;
  resourceType: string;
};
export type RequestDetail = {
  request: RequestRow;
  items: Item[];
  attachments: Attachment[];
  events: (typeof serviceRequestEvents.$inferSelect & {
    actorName?: string;
    actorAvatarUrl?: string | null;
  })[];
  customer: {
    fullName: string;
    email: string;
    phone: string | null;
    secondaryPhone?: string | null;
  };
  assignments?: AssignmentView[];
};
export interface RequestsRepository {
  categories(): Promise<Category[]>;
  create(
    principal: Principal,
    input: RequestInput,
    hash: string,
    staffEmails: string[],
    now: Date,
  ): Promise<{ request: RequestRow; replayed: boolean }>;
  list(
    principal: Principal,
    filters: RequestFilters,
  ): Promise<{
    requests: {
      request: RequestSummaryRow;
      items: Pick<Item, "id" | "categoryId" | "categoryName">[];
      nextVisit?: { inspectionDate: string; id?: string };
    }[];
    nextCursor: string | null;
  }>;
  detail(principal: Principal, id: string): Promise<RequestDetail | null>;
  summary(
    principal: Principal,
    includeAnalytics?: boolean,
  ): Promise<{
    staffOverview?: Awaited<
      ReturnType<typeof import("./staff-overview.repository.js").readStaffOverview>
    >;
    analytics?: {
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
    total: number;
    submitted: number;
    underReview: number;
    highPriority: number;
    completed?: number;
    scheduled?: number;
    reviewing?: number;
    nextVisit?: {
      id: string;
      requestId: string;
      inspectionDate: string;
      services: string[];
    } | null;
  }>;
  review(
    principal: Principal,
    id: string,
    expectedVersion: number,
    priority: RequestRow["priority"] | undefined,
    now: Date,
  ): Promise<void>;
  attachment(
    principal: Principal,
    requestId: string,
    attachmentId: string,
  ): Promise<{ asset: Asset; filename: string } | null>;
  issueUpload(principal: Principal, input: UploadInput, now: Date): Promise<Intent>;
  getUpload(principal: Principal, id: string, now: Date): Promise<Intent>;
  completeUpload(
    principal: Principal,
    id: string,
    asset: VerifiedRequestAsset,
    now: Date,
  ): Promise<Intent>;
  discardUpload(principal: Principal, id: string, now: Date): Promise<void>;
  cleanupCandidates(now: Date): Promise<Intent[]>;
  finishCleanup(id: string, now: Date, confirmed: boolean): Promise<void>;
}
export type VerifiedRequestAsset = {
  cloudinaryAssetId: string;
  publicId: string;
  resourceType: "image" | "video";
  mimeType: string;
  sizeBytes: bigint;
};
export interface RequestMediaProvider {
  sign(intent: Intent): { url: string; fields: Record<string, string> };
  verify(intent: Intent): Promise<VerifiedRequestAsset>;
  destroy(intent: Intent): Promise<void>;
  read(asset: Asset, range?: string): Promise<Response>;
}
