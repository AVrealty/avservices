import type { Principal } from "../auth/auth.types.js";
import type { RequestsService } from "../requests/requests.service.js";
import type { Action, AssignmentsRepository } from "./assignments.types.js";
import { requestRole } from "../requests/requests.policy.js";
import { requireTechnician, requestReadRole } from "./assignments.scope.js";
import {
  appointmentQuery,
  assignmentQuery,
  directoryQuery,
  mutationHash,
  mutationSchemas,
} from "./assignments.validation.js";
import { AppError } from "../../middleware/errors.js";

export class AssignmentsService {
  constructor(
    private repo: AssignmentsRepository,
    private requests: RequestsService,
    private now = () => new Date(),
  ) {}
  async mutate(principal: Principal, action: Action, id: string, body: unknown) {
    requestRole(principal, "staff");
    const input = mutationSchemas[action].parse(body);
    const result = await this.repo.mutate(
      principal,
      action,
      id,
      input,
      mutationHash(action, id, input),
      this.now(),
    );
    return {
      ...(await this.requests.detail(principal, result.requestId)),
      replayed: result.replayed,
      message: "The service details have been updated.",
    };
  }
  async directory(principal: Principal, query: unknown) {
    requestRole(principal, "staff");
    const filters = directoryQuery.parse(query);
    return { ...(await this.repo.directory(filters, this.now())), page: filters.page };
  }
  async forRequest(principal: Principal, id: string) {
    requestRole(principal, "staff");
    return { assignments: (await this.requests.detail(principal, id)).request.assignments };
  }
  async appointments(principal: Principal, query: unknown) {
    requestReadRole(principal);
    const filters = appointmentQuery.parse(query);
    if (["customer", "technician"].includes(principal.user.role)) delete filters.technicianId;
    return { ...(await this.repo.appointments(principal, filters)), page: filters.page };
  }
  async assignments(principal: Principal, query: unknown) {
    requestRole(principal, "reader");
    if (principal.user.role !== "admin" && principal.user.role !== "staff")
      throw new AppError(403, "FORBIDDEN", "This directory is not available for your role.");
    const filters = assignmentQuery.parse(query);
    return { ...(await this.repo.assignments(principal, filters)), page: filters.page };
  }
  jobs(principal: Principal, query: unknown) {
    requireTechnician(principal);
    return this.requests.list(principal, query);
  }
  job(principal: Principal, id: string) {
    requireTechnician(principal);
    return this.requests.detail(principal, id);
  }
  summary(principal: Principal) {
    requireTechnician(principal);
    return this.repo.jobSummary(principal, this.now());
  }
}
