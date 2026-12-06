import type { Principal } from "../auth/auth.types.js";
import type {
  RequestsRepository,
  RequestMediaProvider,
  RequestRow,
  RequestSummaryRow,
} from "./requests.types.js";
import {
  createRequestSchema,
  requestHash,
  uploadInputSchema,
  decodeRequestCursor,
  listQuerySchema,
  requestLimits,
} from "./requests.validation.js";
import { requestRole } from "./requests.policy.js";
import { AppError } from "../../middleware/errors.js";
import { requestReadRole } from "../assignments/assignments.scope.js";

export const requestReference = (number: bigint) => `AV-${number.toString().padStart(6, "0")}`;
function summary(row: RequestSummaryRow) {
  return {
    id: row.id,
    reference: requestReference(row.requestNumber),
    status: row.status,
    priority: row.priority,
    version: row.version,
    createdAt: row.createdAt,
    city: row.city,
  };
}
export class RequestsService {
  constructor(
    private repo: RequestsRepository,
    private provider: RequestMediaProvider,
    private staffEmails: string[],
    private now = () => new Date(),
  ) {}
  async catalogue() {
    return { services: await this.repo.categories(), limits: requestLimits };
  }
  async create(principal: Principal, body: unknown) {
    requestRole(principal, "customer");
    const input = createRequestSchema.parse(body);
    const result = await this.repo.create(
      principal,
      input,
      requestHash(input),
      this.staffEmails,
      this.now(),
    );
    return {
      request: { ...summary(result.request), itemCount: input.categoryIds.length },
      replayed: result.replayed,
    };
  }
  async list(principal: Principal, query: unknown) {
    requestReadRole(principal);
    const filters = listQuerySchema.parse(query);
    const result = await this.repo.list(principal, {
      ...filters,
      cursor: decodeRequestCursor(filters.cursor),
    });
    return {
      requests: result.requests.map(({ request, items, nextVisit }) => ({
        ...summary(request),
        itemCount: items.length,
        services: items,
        ...(nextVisit ? { nextVisit } : {}),
      })),
      nextCursor: result.nextCursor,
    };
  }
  async detail(principal: Principal, id: string) {
    requestReadRole(principal);
    const result = await this.repo.detail(principal, id);
    if (!result) throw new AppError(404, "REQUEST_NOT_FOUND", "This request is not available.");
    const { request } = result;
    const contact: {
      customer?: {
        fullName: string;
        phone: string | null;
        secondaryPhone?: string | null;
        email?: string;
      };
    } = {};
    if (principal.user.role !== "customer") contact.customer = result.customer;
    return {
      request: {
        ...summary(request),
        updatedAt: request.updatedAt,
        description:
          request.description ??
          [
            ...result.items
              .filter((item) => item.description)
              .map((item) => `${item.categoryName}: ${item.description}`),
            request.notes,
          ]
            .filter(Boolean)
            .join("\n\n"),
        streetAddress: request.streetAddress,
        stateCode: request.stateCode,
        countryCode: request.countryCode,
        postalCode: request.postalCode,
        location: {
          latitude: request.latitude,
          longitude: request.longitude,
          accuracyMeters: request.locationAccuracyMeters,
        },
        preferredTiming: request.preferredTiming,
        assignments: result.assignments ?? [],
        ...contact,
        items: result.items.map((item) => ({
          id: item.id,
          categoryId: item.categoryId,
          categoryName: item.categoryName,
          inspectionRequired: item.inspectionRequired,
          workStartedAt: item.workStartedAt,
        })),
        attachments: result.attachments.map((file) => ({
          id: file.id,
          requestItemId: file.requestItemId,
          filename: file.originalFilename,
          mimeType: file.mimeType,
          sizeBytes: Number(file.sizeBytes),
          kind: file.resourceType,
          contentUrl: `/api/v1/requests/${request.id}/attachments/${file.id}/content`,
        })),
        events: result.events.map((event) => ({
          id: event.id,
          type: event.eventType,
          status: event.toStatus,
          priority: event.toPriority,
          createdAt: event.createdAt,
          ...(principal.user.role === "staff"
            ? {
                actorName: event.actorName,
                actorAvatarUrl: event.actorAvatarUrl,
              }
            : {}),
        })),
      },
    };
  }
  async counts(principal: Principal, includeAnalytics = false) {
    requestReadRole(principal);
    return this.repo.summary(principal, includeAnalytics);
  }
  async review(
    principal: Principal,
    id: string,
    version: number,
    priority?: RequestRow["priority"],
  ) {
    requestRole(principal, "staff");
    await this.repo.review(principal, id, version, priority, this.now());
    return { ...(await this.detail(principal, id)), message: "The request is now under review." };
  }
  async issue(principal: Principal, body: unknown) {
    requestRole(principal, "customer");
    const input = uploadInputSchema.parse(body);
    const intent = await this.repo.issueUpload(principal, input, this.now());
    return {
      id: intent.id,
      state: intent.state,
      expiresAt: intent.expiresAt,
      upload: intent.state === "ready" ? null : this.provider.sign(intent),
    };
  }
  async complete(principal: Principal, id: string) {
    requestRole(principal, "customer");
    const intent = await this.repo.getUpload(principal, id, this.now());
    if (intent.state === "ready") return { id, state: "ready" };
    let asset;
    try {
      asset = await this.provider.verify(intent);
    } catch (error) {
      if (error instanceof AppError && error.status === 400)
        await this.repo.discardUpload(principal, id, this.now());
      throw error;
    }
    const ready = await this.repo.completeUpload(principal, id, asset, this.now());
    return { id: ready.id, state: ready.state };
  }
  async discard(principal: Principal, id: string) {
    requestRole(principal, "customer");
    await this.repo.discardUpload(principal, id, this.now());
    return { message: "The unused upload has been removed." };
  }
  async content(principal: Principal, requestId: string, attachmentId: string, range?: string) {
    requestReadRole(principal);
    if (range && !/^bytes=(\d+-\d*|-\d+)$/.test(range))
      throw new AppError(416, "INVALID_RANGE", "Choose a valid media range.");
    const attachment = await this.repo.attachment(principal, requestId, attachmentId);
    if (!attachment)
      throw new AppError(404, "ATTACHMENT_NOT_FOUND", "This attachment is not available.");
    const response = await this.provider.read(attachment.asset, range);
    return { response, filename: attachment.filename, mimeType: attachment.asset.mimeType };
  }
  async cleanup() {
    const rows = await this.repo.cleanupCandidates(this.now());
    for (const row of rows) {
      let confirmed = false;
      try {
        await this.provider.destroy(row);
        confirmed = true;
      } catch {
        console.error("Request upload cleanup deferred", { intentId: row.id });
      }
      await this.repo.finishCleanup(row.id, this.now(), confirmed);
    }
    return rows.length;
  }
}
