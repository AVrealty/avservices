import { fireEvent, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { LiveWorkflowPanel } from "../src/components/work/LiveWorkflowPanel";
import { decimalCents } from "../src/utils/estimateMoney";
import { AssignmentMessages } from "../src/components/work/AssignmentMessages";
import { LiveAppointmentsPage } from "../src/components/dashboard/LiveAppointmentsPage";
import { work, report, estimate, savedRequest, response, mount } from "./work.helpers";
import type { ServiceWork } from "../src/types/work";
import { uploadRequestAttachment } from "../src/services/requestUploads";
vi.mock("../src/services/requestUploads", () => ({ uploadRequestAttachment: vi.fn() }));

function mockWork(initial: ServiceWork, after = initial, failOnce = false) {
  let attempts = 0;
  const fetch = vi.fn(async (path: string, options?: RequestInit) => {
    if (options?.method === "POST") {
      if (failOnce && ++attempts === 1)
        return response(
          { error: { code: "SERVICE_UNAVAILABLE", message: "Please retry this action." } },
          503,
        );
      return response({
        work: after,
        request: { ...savedRequest, status: after.status, version: after.version },
        replayed: false,
        message: "Your changes have been saved.",
      });
    }
    return response(
      path.includes("/messages")
        ? { viewerId: "viewer", messages: [], hasMore: false }
        : { work: initial },
    );
  });
  vi.stubGlobal("fetch", fetch);
  return fetch;
}
function actions(fetch: ReturnType<typeof mockWork>) {
  return fetch.mock.calls.filter(([, options]) => options?.method === "POST");
}
describe("live service workflow", () => {
  it("binds report evidence to the saved draft and preserves it across an upload retry", async () => {
    const draft = {
      ...report,
      status: "draft" as const,
      findings: "Inspected the compressor.",
      submittedAt: null,
    };
    const initial = { ...work, reports: [draft] };
    const fetch = mockWork(initial, {
      ...work,
      version: 3,
      status: "inspection_review",
      reports: [report],
    });
    const upload = vi
      .mocked(uploadRequestAttachment)
      .mockRejectedValueOnce(new Error("Upload interrupted. Please retry."))
      .mockImplementationOnce(async (_file, _draft, _csrf, _signal, onIntent, progress) => {
        onIntent("upload-1");
        progress(100);
        return "upload-1";
      });
    mount(
      "technician",
      <LiveWorkflowPanel request={savedRequest} role="technician" onUpdated={vi.fn()} />,
    );
    await userEvent.upload(
      await screen.findByLabelText(/Photos & videos/),
      new File(["photo"], "compressor.png", { type: "image/png" }),
    );
    await userEvent.click(screen.getByRole("button", { name: "Submit inspection report" }));
    expect(await screen.findByText("Upload interrupted. Please retry.")).toBeInTheDocument();
    expect(actions(fetch)).toHaveLength(0);
    expect(screen.getByText("compressor.png")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Submit inspection report" }));
    expect(await screen.findByText("Your changes have been saved.")).toBeInTheDocument();
    expect(upload.mock.calls.at(-1)?.[1]).toBe(draft.id);
    expect(upload.mock.calls.at(-1)?.[2]).toBe("work-csrf");
    expect(upload.mock.calls.at(-1)?.[6]).toBe("/service-work/uploads");
    expect(JSON.parse(String(actions(fetch)[0][1]?.body))).toMatchObject({
      id: draft.id,
      expectedVersion: 1,
      uploadIntentIds: ["upload-1"],
    });
  });
  it("lets the assigned technician submit an inspection and then locks the submitted report", async () => {
    const fetch = mockWork(work, {
      ...work,
      version: 3,
      status: "inspection_review",
      reports: [report],
    });
    mount(
      "technician",
      <LiveWorkflowPanel request={savedRequest} role="technician" onUpdated={vi.fn()} />,
    );
    await screen.findByRole("heading", { name: /inspection report · Appliance Repair/i });
    fireEvent.change(screen.getByLabelText("Findings"), { target: { value: report.findings } });
    fireEvent.change(screen.getByLabelText("Recommended work"), {
      target: { value: report.recommendations },
    });
    await userEvent.click(screen.getByRole("button", { name: "Submit inspection report" }));
    expect(await screen.findByText("Your changes have been saved.")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Submit inspection report" }),
    ).not.toBeInTheDocument();
    const [path, options] = actions(fetch)[0];
    expect(path).toBe("/api/v1/service-work/requests/request-1/actions");
    expect(JSON.parse(String(options?.body))).toMatchObject({
      action: "report_save",
      kind: "inspection",
      assignmentId: "group-1",
      appointmentId: "visit-1",
      submit: true,
      expectedRequestVersion: 2,
    });
    expect(options?.headers).toMatchObject({ "X-CSRF-Token": "work-csrf" });
    expect(screen.queryByRole("button", { name: "Approve estimate" })).not.toBeInTheDocument();
  });
  it("opens a completion report only after staff start the repair", async () => {
    mockWork({
      ...work,
      status: "repair_in_progress",
      currentEstimateId: estimate.id,
      estimates: [{ ...estimate, status: "accepted", items: undefined, totalCents: undefined }],
    });
    mount(
      "technician",
      <LiveWorkflowPanel request={savedRequest} role="technician" onUpdated={vi.fn()} />,
    );
    expect(
      await screen.findByRole("button", { name: "Submit completion report" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Submit inspection report" }),
    ).not.toBeInTheDocument();
    expect(screen.queryByText("$250.00")).not.toBeInTheDocument();
  });
  it("allows staff to accept a submitted inspection and then prepare an estimate", async () => {
    const fetch = mockWork(
      { ...work, status: "inspection_review", reports: [report] },
      {
        ...work,
        version: 3,
        status: "ready_for_estimate",
        inspectionReady: true,
        reports: [{ ...report, version: 2, status: "accepted" }],
      },
    );
    mount("staff", <LiveWorkflowPanel request={savedRequest} role="staff" onUpdated={vi.fn()} />);
    await userEvent.click(await screen.findByRole("button", { name: "Accept report" }));
    expect(await screen.findByRole("heading", { name: "Create estimate" })).toBeInTheDocument();
    expect(JSON.parse(String(actions(fetch)[0][1]?.body))).toMatchObject({
      action: "report_review",
      decision: "accept",
      id: report.id,
      expectedVersion: 1,
    });
  });
  it("requires follow-up instead of accepting an incomplete inspection", async () => {
    mockWork({ ...work, status: "inspection_review", reports: [{ ...report, outcome: "unable" }] });
    mount("staff", <LiveWorkflowPanel request={savedRequest} role="staff" onUpdated={vi.fn()} />);
    expect(await screen.findByRole("button", { name: "Accept report" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Request changes" })).toBeEnabled();
  });
  it("requires explicit customer approval and sends exact revision/version identifiers", async () => {
    const initial = {
      ...work,
      assignments: [],
      status: "awaiting_approval" as const,
      currentEstimateId: estimate.id,
      estimates: [estimate],
    };
    const fetch = mockWork(initial, {
      ...initial,
      version: 3,
      status: "awaiting_parts",
      estimates: [{ ...estimate, version: 3, status: "accepted" }],
    });
    mount(
      "customer",
      <LiveWorkflowPanel request={savedRequest} role="customer" onUpdated={vi.fn()} />,
    );
    const approve = await screen.findByRole("button", { name: "Approve estimate" });
    expect(approve).toBeDisabled();
    await userEvent.click(screen.getByRole("checkbox", { name: /I approve this scope/ }));
    await userEvent.click(approve);
    expect(await screen.findByRole("button", { name: "Confirm parts ready" })).toBeDisabled();
    expect(JSON.parse(String(actions(fetch)[0][1]?.body))).toMatchObject({
      action: "estimate_decide",
      id: estimate.id,
      expectedVersion: 2,
      decision: "accept",
    });
    expect(screen.queryByRole("textbox", { name: "Message" })).not.toBeInTheDocument();
  });
  it("lets customers request an estimate revision with a note", async () => {
    const initial = {
      ...work,
      assignments: [],
      status: "awaiting_approval" as const,
      currentEstimateId: estimate.id,
      estimates: [estimate],
    };
    const fetch = mockWork(initial, {
      ...initial,
      status: "estimate_changes_requested",
      version: 3,
    });
    mount(
      "customer",
      <LiveWorkflowPanel request={savedRequest} role="customer" onUpdated={vi.fn()} />,
    );
    fireEvent.change(await screen.findByLabelText("Request changes"), {
      target: { value: "Please clarify the labor scope." },
    });
    await userEvent.click(screen.getByRole("button", { name: "Send change request" }));
    await waitFor(() => expect(actions(fetch)).toHaveLength(1));
    expect(JSON.parse(String(actions(fetch)[0][1]?.body))).toMatchObject({
      decision: "changes_requested",
      note: "Please clarify the labor scope.",
    });
  });
  it("keeps a failed parts confirmation frozen and retries the same operation key", async () => {
    const initial = {
      ...work,
      assignments: [],
      status: "awaiting_parts" as const,
      currentEstimateId: estimate.id,
      estimates: [{ ...estimate, status: "accepted" as const }],
    };
    const fetch = mockWork(initial, { ...initial, status: "ready_for_repair", version: 3 }, true);
    mount(
      "customer",
      <LiveWorkflowPanel request={savedRequest} role="customer" onUpdated={vi.fn()} />,
    );
    await userEvent.click(await screen.findByRole("checkbox", { name: /All listed parts/ }));
    await userEvent.click(screen.getByRole("button", { name: "Confirm parts ready" }));
    await userEvent.click(await screen.findByRole("button", { name: "Retry saved action" }));
    expect(await screen.findByText("Your changes have been saved.")).toBeInTheDocument();
    const posts = actions(fetch);
    expect(posts).toHaveLength(2);
    expect(posts[0][1]?.body).toBe(posts[1][1]?.body);
    expect(JSON.parse(String(posts[0][1]?.body))).toMatchObject({
      action: "parts_ready",
      confirmed: true,
    });
  });
  it("replaces manual closure with staff cash confirmation after completion is ready", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(true);
    const initial = {
      ...work,
      status: "ready_to_close" as const,
      completionReady: true,
      customerConfirmed: true,
    };
    const fetch = vi.fn(async (path: string) => {
      if (path.endsWith("/payment"))
        return response({
          viewerId: "viewer",
          requestId: savedRequest.id,
          version: 2,
          canPay: true,
          onlineEnabled: true,
          amountCents: 25000,
          payment: null,
        });
      if (path.includes("/messages")) return response({ messages: [], hasMore: false });
      return response({ work: initial });
    });
    vi.stubGlobal("fetch", fetch);
    mount("staff", <LiveWorkflowPanel request={savedRequest} role="staff" onUpdated={vi.fn()} />);
    expect(
      await screen.findByRole("button", { name: "Confirm cash received and close" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Close service request" })).not.toBeInTheDocument();
  });
  it("keeps administrator request views read-only", async () => {
    mockWork({
      ...work,
      status: "inspection_review",
      reports: [report],
      inspectionReady: true,
      estimates: [{ ...estimate, status: "draft" }],
    });
    mount("admin", <LiveWorkflowPanel request={savedRequest} role="admin" onUpdated={vi.fn()} />);
    await screen.findByText(report.findings);
    for (const name of [
      "Accept report",
      "Request changes",
      "Send to customer",
      "Save estimate draft",
      "Send message",
      "Close service request",
    ])
      expect(screen.queryByRole("button", { name })).not.toBeInTheDocument();
  });
  it("does not render workflow data when the session changed to another account", async () => {
    mockWork({ ...work, viewerId: "another-user", reports: [report] });
    mount("staff", <LiveWorkflowPanel request={savedRequest} role="staff" onUpdated={vi.fn()} />);
    expect(await screen.findByText("Your account changed. Reload this page.")).toBeInTheDocument();
    expect(screen.queryByText(report.findings)).not.toBeInTheDocument();
  });
});
describe("estimate amounts", () => {
  it("converts decimal inputs exactly and rejects ambiguous or negative values", () => {
    expect(decimalCents("19.99")).toBe(1999);
    expect(decimalCents("0.10")).toBe(10);
    expect(decimalCents("12")).toBe(1200);
    for (const value of ["1e3", "-1", "1.999", "Infinity", "1000001"])
      expect(() => decimalCents(value)).toThrow();
  });
});
describe("private assignment messages", () => {
  it("retries an uncertain send without changing its operation key or content", async () => {
    let attempts = 0;
    const fetch = vi.fn(async (_path: string, options?: RequestInit) => {
      if (options?.method === "POST" && ++attempts === 1)
        return response({ error: { code: "SERVICE_UNAVAILABLE", message: "Try again." } }, 503);
      return response({
        viewerId: "viewer",
        hasMore: false,
        messages:
          options?.method === "POST"
            ? [
                {
                  id: "message-1",
                  senderName: "Viewer",
                  senderRole: "technician",
                  body: "Please confirm the part.",
                  createdAt: "2026-11-03T10:00:00Z",
                },
              ]
            : [],
      });
    });
    vi.stubGlobal("fetch", fetch);
    mount(
      "technician",
      <AssignmentMessages id="group-1" name="Alex" role="technician" closed={false} />,
    );
    fireEvent.change(await screen.findByLabelText("Message"), {
      target: { value: "Please confirm the part." },
    });
    await userEvent.click(screen.getByRole("button", { name: "Send message" }));
    expect(await screen.findByRole("button", { name: "Retry message" })).toBeInTheDocument();
    expect(screen.getByLabelText("Message")).toBeDisabled();
    await userEvent.click(screen.getByRole("button", { name: "Retry message" }));
    expect(await screen.findByText("Please confirm the part.")).toBeInTheDocument();
    const posts = fetch.mock.calls.filter(([, options]) => options?.method === "POST");
    expect(posts).toHaveLength(2);
    expect(posts[0][1]?.body).toBe(posts[1][1]?.body);
    expect(posts[1][1]?.headers).toMatchObject({ "X-CSRF-Token": "work-csrf" });
  });
});

describe("completed request calendar history", () => {
  it("retains a closed request's visit history without rescheduling controls", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        response({
          hasMore: false,
          appointments: [
            {
              id: "visit-1",
              assignmentId: "group-1",
              assignmentStatus: "active",
              requestId: savedRequest.id,
              requestStatus: "closed",
              reference: savedRequest.reference,
              city: "San Antonio",
              technicianName: "Alex Technician",
              inspectionDate: "2026-11-03",
              status: "scheduled",
              version: 1,
              requestVersion: 8,
            },
          ],
        }),
      ),
    );
    mount("staff", <LiveAppointmentsPage role="staff" />);
    expect(await screen.findByText("Closed request")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: savedRequest.reference })).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /reschedule|cancel inspection/i }),
    ).not.toBeInTheDocument();
  });
});
