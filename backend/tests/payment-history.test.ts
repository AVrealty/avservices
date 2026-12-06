import { describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { PaymentsService } from "../src/modules/payments/payments.service.js";
import { paymentInvoice } from "../src/modules/payments/payments.invoice.js";
import { queryDatabase } from "./query-db.helpers.js";
import { makePrincipal, now } from "./requests.helpers.js";

describe("customer paid invoices", () => {
  it("scopes paginated history to the signed-in customer and paid records", async () => {
    const principal = makePrincipal(),
      id = randomUUID(),
      requestId = randomUUID();
    const q = queryDatabase([
      {
        match: /from "service_payments"/,
        rows: Array.from({ length: 11 }, () => [
          id,
          requestId,
          "2",
          "cash",
          15200,
          "USD",
          now.toISOString(),
          "Lawn care & repairs",
        ]),
      },
    ]);
    const result = await new PaymentsService(q.db, null).history(principal, 2);
    expect(result.payments).toHaveLength(10);
    expect(result.hasNext).toBe(true);
    expect(result.payments[0]).toMatchObject({
      reference: "AV-000002",
      method: "cash",
      amountCents: 15200,
    });
    expect(() => JSON.stringify(result)).not.toThrow();
    expect(q.queries[0].params).toEqual(
      expect.arrayContaining([principal.user.id, "paid", 11, 10]),
    );
    expect(q.queries[0].text).toContain('"service_requests"."customer_id" =');
  });
  it("returns no invoice for another customer's payment or an unpaid payment", async () => {
    const principal = makePrincipal(),
      id = randomUUID();
    const q = queryDatabase([{ match: /from "service_payments"/, rows: [] }]);
    await expect(new PaymentsService(q.db, null).invoice(principal, id)).rejects.toMatchObject({
      status: 404,
    });
    expect(q.queries[0].params).toEqual(expect.arrayContaining([id, "paid", principal.user.id]));
    expect(q.queries).toHaveLength(1);
  });
  it.each(["technician", "staff", "admin"] as const)(
    "blocks %s history and invoices before reading data",
    async (role) => {
      const q = queryDatabase(),
        service = new PaymentsService(q.db, null),
        principal = makePrincipal(role);
      await expect(service.history(principal, 1)).rejects.toMatchObject({ status: 403 });
      await expect(service.invoice(principal, randomUUID())).rejects.toMatchObject({ status: 403 });
      expect(q.queries).toHaveLength(0);
    },
  );
  it("uses the paid estimate's charges and escapes customer-visible invoice text", async () => {
    const principal = makePrincipal(),
      id = randomUUID(),
      requestId = randomUUID(),
      estimateId = randomUUID();
    const q = queryDatabase([
      {
        match: /from "service_payments"/,
        rows: [
          [
            id,
            requestId,
            "3",
            "stripe",
            18800,
            "USD",
            now.toISOString(),
            "Electrical & HVAC",
            estimateId,
            "<script>private</script>",
          ],
        ],
      },
      { match: /from "service_estimate_items"/, rows: [["Repair <board>", 1, 18800]] },
    ]);
    const invoice = await new PaymentsService(q.db, null).invoice(principal, id);
    const html = paymentInvoice(invoice);
    expect(q.queries[1].params).toContain(estimateId);
    expect(html).toContain("Total paid: $188.00");
    expect(html).toContain("AV-000003");
    expect(html).toContain("&lt;script&gt;private&lt;/script&gt;");
    expect(html).not.toContain("<script>");
    expect(html).toContain("Repair &lt;board&gt;");
    expect(q.pending).toHaveLength(0);
  });
});
