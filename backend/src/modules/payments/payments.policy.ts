import { and, eq } from "drizzle-orm";
import { servicePayments } from "../../db/schema/index.js";
import type { RequestTransaction } from "../requests/requests.policy.js";
import { acceptedCoverage, customerConfirmed, type WorkSnapshot } from "../work/work.snapshot.js";
import { requireApprovedEstimate } from "../work/work.estimates.js";
import { AppError } from "../../middleware/errors.js";

export function paymentEstimate(snapshot: WorkSnapshot) {
  const estimate = requireApprovedEstimate(snapshot);
  if (!acceptedCoverage(snapshot, "completion"))
    throw new AppError(
      409,
      "COMPLETION_REVIEWS_REQUIRED",
      "Accept completion reports for every service before collecting payment.",
    );
  if (!customerConfirmed(snapshot))
    throw new AppError(
      409,
      "CUSTOMER_CONFIRMATION_REQUIRED",
      "The customer must confirm every completed service before payment and closure.",
    );
  return estimate;
}

export async function paidForEstimate(
  tx: Pick<RequestTransaction, "select">,
  requestId: string,
  estimateId?: string,
) {
  const [payment] = await tx
    .select()
    .from(servicePayments)
    .where(
      and(
        eq(servicePayments.requestId, requestId),
        estimateId ? eq(servicePayments.estimateId, estimateId) : undefined,
        eq(servicePayments.status, "paid"),
      ),
    )
    .limit(1);
  return payment;
}
