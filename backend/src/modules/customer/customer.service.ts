import type { Principal } from "../auth/auth.types.js";
import type { CustomerRepository } from "./customer.repository.js";
import type { WorkRepository } from "../work/work.repository.js";
import { workCommand, hashCommand } from "../work/work.validation.js";
import { workRole } from "../work/work.policy.js";
import { AppError } from "../../middleware/errors.js";

export class CustomerService {
  constructor(
    public readonly reads: CustomerRepository,
    private work: Pick<WorkRepository, "mutate">,
  ) {}
  async act(principal: Principal, requestId: string, body: unknown) {
    workRole(principal, ["customer"]);
    const input = workCommand.parse(body);
    if (!["estimate_decide", "parts_ready", "completion_respond"].includes(input.action))
      throw new AppError(403, "FORBIDDEN", "This action is not available for your account.");
    const result = await this.work.mutate(
      principal,
      requestId,
      input,
      hashCommand({ requestId, input }),
      new Date(),
    );
    return {
      overview: await this.reads.overview(principal, requestId),
      replayed: result.replayed,
      message:
        input.action === "estimate_decide"
          ? input.decision === "accept"
            ? "Estimate approved."
            : "Your requested changes have been sent to our team."
          : input.action === "parts_ready"
            ? "Parts confirmed as ready."
            : "Your response has been sent to our team.",
    };
  }
}
