import type { Principal } from "../auth/auth.types.js";
import type { RequestsService } from "../requests/requests.service.js";
import type { RequestsRepository, RequestMediaProvider } from "../requests/requests.types.js";
import type { WorkRepository } from "./work.repository.js";
import {
  workCommand,
  messageInput,
  pageQuery,
  reviewQuery,
  hashCommand,
} from "./work.validation.js";
import { uploadInputSchema } from "../requests/requests.validation.js";
import { workRole } from "./work.policy.js";
import { AppError } from "../../middleware/errors.js";

export class WorkService {
  constructor(
    private repo: WorkRepository,
    private requests: RequestsService,
    private uploads: Pick<
      RequestsRepository,
      "issueUpload" | "getUpload" | "completeUpload" | "discardUpload"
    >,
    private media: RequestMediaProvider,
    private now = () => new Date(),
  ) {}
  async detail(principal: Principal, requestId: string) {
    const work = await this.repo.detail(principal, requestId);
    if (!work) throw new AppError(404, "REQUEST_NOT_FOUND", "This request is not available.");
    return { work };
  }
  async act(principal: Principal, requestId: string, body: unknown) {
    const input = workCommand.parse(body);
    workRole(
      principal,
      input.action === "report_save"
        ? ["technician"]
        : ["estimate_decide", "parts_ready", "completion_respond", "cash_report"].includes(
              input.action,
            )
          ? ["customer"]
          : ["staff"],
    );
    const result = await this.repo.mutate(
      principal,
      requestId,
      input,
      hashCommand({ requestId, input }),
      this.now(),
    );
    return {
      ...(await this.detail(principal, requestId)),
      ...(await this.requests.detail(principal, requestId)),
      replayed: result.replayed,
      message: "Your changes have been saved.",
    };
  }
  reviews(principal: Principal, query: unknown) {
    const input = reviewQuery.parse(query);
    return this.repo.reviews(principal, input.kind, input.page, input.limit);
  }
  estimates(principal: Principal, query: unknown) {
    const input = pageQuery.parse(query);
    return this.repo.estimates(principal, input.page, input.limit);
  }
  messages(principal: Principal, id: string, query: unknown) {
    const input = pageQuery.parse(query);
    return this.repo.messages(principal, id, input.page, input.limit);
  }
  async sendMessage(principal: Principal, id: string, body: unknown) {
    const input = messageInput.parse(body);
    await this.repo.sendMessage(principal, id, input, hashCommand({ id, input }), this.now());
    return { ...(await this.repo.messages(principal, id, 1, 20)), message: "Message sent." };
  }
  async issueUpload(principal: Principal, body: unknown) {
    workRole(principal, ["technician"]);
    const intent = await this.uploads.issueUpload(
      principal,
      uploadInputSchema.parse(body),
      this.now(),
    );
    return {
      id: intent.id,
      state: intent.state,
      upload: intent.state === "ready" ? null : this.media.sign(intent),
      expiresAt: intent.expiresAt,
    };
  }
  async completeUpload(principal: Principal, id: string) {
    workRole(principal, ["technician"]);
    const intent = await this.uploads.getUpload(principal, id, this.now());
    if (intent.state === "ready") return { id, state: "ready" };
    let asset;
    try {
      asset = await this.media.verify(intent);
    } catch (error) {
      if (error instanceof AppError && error.status === 400)
        await this.uploads.discardUpload(principal, id, this.now());
      throw error;
    }
    await this.uploads.completeUpload(principal, id, asset, this.now());
    return { id, state: "ready" };
  }
  async discardUpload(principal: Principal, id: string) {
    workRole(principal, ["technician"]);
    await this.uploads.discardUpload(principal, id, this.now());
    return { message: "Unused upload removed." };
  }
  async content(principal: Principal, reportId: string, id: string, range?: string) {
    if (range && !/^bytes=(\d+-\d*|-\d+)$/.test(range))
      throw new AppError(416, "INVALID_RANGE", "Choose a valid media range.");
    const file = await this.repo.attachment(principal, reportId, id);
    if (!file) throw new AppError(404, "ATTACHMENT_NOT_FOUND", "This attachment is not available.");
    return {
      response: await this.media.read(file.asset, range),
      filename: file.filename,
      mimeType: file.asset.mimeType,
    };
  }
}
