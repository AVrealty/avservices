import { randomUUID } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import {
  acceptedCoverage,
  inspectionHash,
  reportCovers,
} from "../src/modules/work/work.snapshot.js";
import { workRole, retryTransaction } from "../src/modules/work/work.policy.js";
import { estimateTotal, requireApprovedEstimate } from "../src/modules/work/work.estimates.js";
import { workCommand, messageInput } from "../src/modules/work/work.validation.js";
import { makePrincipal } from "./requests.helpers.js";
import { workFixture } from "./work.helpers.js";

describe("service workflow invariants", () => {
  it("requires inspection coverage of every selected service", () => {
    const f = workFixture();
    expect(acceptedCoverage(f.snapshot, "inspection")).toBe(true);
    f.snapshot.coverage.pop();
    expect(reportCovers(f.snapshot, f.report)).toBe(false);
    expect(acceptedCoverage(f.snapshot, "inspection")).toBe(false);
  });
  it("does not accept unassigned, stale, returned or unable reports as coverage", () => {
    const f = workFixture();
    for (const status of ["submitted", "draft", "changes_requested"] as const)
      expect(
        acceptedCoverage({ ...f.snapshot, latest: [{ ...f.report, status }] }, "inspection"),
      ).toBe(false);
    expect(
      acceptedCoverage(
        { ...f.snapshot, latest: [{ ...f.report, outcome: "unable" }] },
        "inspection",
      ),
    ).toBe(false);
    expect(
      acceptedCoverage(
        {
          ...f.snapshot,
          selected: [...f.snapshot.selected, { ...f.snapshot.selected[0], id: randomUUID() }],
        },
        "inspection",
      ),
    ).toBe(false);
    expect(acceptedCoverage({ ...f.snapshot, assignments: [] }, "inspection")).toBe(false);
  });
  it("invalidates approvals when inspection revision or assigned scope changes", () => {
    const f = workFixture();
    f.snapshot.published = f.estimate;
    expect(requireApprovedEstimate(f.snapshot)).toBe(f.estimate);
    const before = inspectionHash(f.snapshot);
    f.snapshot.latest[0] = { ...f.report, id: randomUUID(), revision: 2 };
    expect(inspectionHash(f.snapshot)).not.toBe(before);
    expect(() => requireApprovedEstimate(f.snapshot)).toThrow();
  });
  it("requires completion reports for the current approved revision", () => {
    const f = workFixture();
    f.snapshot.published = f.estimate;
    f.snapshot.latest = [{ ...f.report, kind: "completion", estimateId: randomUUID() }];
    f.snapshot.completion = f.itemIds.map((itemId) => ({ itemId, report: f.snapshot.latest[0] }));
    expect(acceptedCoverage(f.snapshot, "completion")).toBe(false);
    f.snapshot.latest[0].estimateId = f.estimate.id;
    expect(acceptedCoverage(f.snapshot, "completion")).toBe(true);
  });
  it("calculates exact integer cents and rejects oversized totals", () => {
    expect(
      estimateTotal([
        { quantity: 3, unitCents: 1999 },
        { quantity: 2, unitCents: 101 },
      ]),
    ).toBe(6199);
    expect(() => estimateTotal([{ quantity: 1000, unitCents: 100000000 }])).toThrow();
    expect(() => estimateTotal([{ quantity: 1, unitCents: NaN }])).toThrow();
  });
  it.each(["admin", "customer", "technician"] as const)(
    "denies %s staff operation privileges",
    (role) => {
      const principal = makePrincipal(role);
      principal.technicianStatus = "verified";
      expect(() => workRole(principal, ["staff"])).toThrow();
    },
  );
  it("blocks restricted and unverified technician sessions", () => {
    const p = makePrincipal("technician");
    expect(() => workRole(p, ["technician"])).toThrow();
    p.technicianStatus = "verified";
    p.passwordChangeOnly = true;
    expect(() => workRole(p, ["technician"])).toThrow();
  });
  it("rejects forged prices, arbitrary statuses, empty messages and missing parts confirmation", () => {
    const base = { operationKey: randomUUID(), expectedRequestVersion: 1 };
    expect(
      workCommand.safeParse({
        ...base,
        action: "parts_ready",
        id: randomUUID(),
        expectedVersion: 1,
        confirmed: false,
      }).success,
    ).toBe(false);
    expect(
      workCommand.safeParse({ ...base, action: "close_request", note: "", status: "closed" })
        .success,
    ).toBe(false);
    expect(
      workCommand.safeParse({
        ...base,
        action: "estimate_save",
        scope: "repair",
        notes: "",
        items: [{ description: "labor", quantity: 1, unitCents: 10.5 }],
        parts: [],
      }).success,
    ).toBe(false);
    expect(messageInput.safeParse({ operationKey: randomUUID(), body: "   " }).success).toBe(false);
  });
  it("retries only rolled-back deadlock / serialization failures with a fixed bound", async () => {
    const run = vi
      .fn()
      .mockRejectedValueOnce({ cause: { code: "40P01" } })
      .mockResolvedValue("saved");
    await expect(retryTransaction(run)).resolves.toBe("saved");
    expect(run).toHaveBeenCalledTimes(2);
    const failing = vi.fn().mockRejectedValue({ code: "40001" });
    await expect(retryTransaction(failing)).rejects.toEqual({ code: "40001" });
    expect(failing).toHaveBeenCalledTimes(3);
    const ordinary = vi.fn().mockRejectedValue(new Error("offline"));
    await expect(retryTransaction(ordinary)).rejects.toThrow("offline");
    expect(ordinary).toHaveBeenCalledOnce();
  });
});
