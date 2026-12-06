import { fireEvent, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { PaymentCard } from "../src/components/work/PaymentCard";
import { mount, response } from "./work.helpers";

const detail = {
  viewerId: "viewer",
  requestId: "request-1",
  version: 4,
  canPay: true,
  onlineEnabled: true,
  amountCents: 25000,
  payment: null,
};

describe("service payment controls", () => {
  it("provides online payment and explains cash paid by someone at the property", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(response(detail)));
    mount("customer", <PaymentCard requestId="request-1" version={4} onUpdated={vi.fn()} />);
    expect(await screen.findByRole("button", { name: "Pay online with Stripe" })).toBeEnabled();
    expect(screen.getByText(/family member at the property/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Confirm cash/ })).not.toBeInTheDocument();
  });
  it("records the receiver, actual amount and authenticated CSRF token for staff cash confirmation", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(true);
    const fetch = vi.fn(async (_path: string, init?: RequestInit) =>
      response(init?.method === "POST" ? { paid: true } : detail),
    );
    vi.stubGlobal("fetch", fetch);
    const updated = vi.fn();
    mount("staff", <PaymentCard requestId="request-1" version={4} staff onUpdated={updated} />);
    fireEvent.change(await screen.findByLabelText(/Cash received by/), {
      target: { value: "Alex Technician" },
    });
    fireEvent.change(screen.getByLabelText(/Amount received/), { target: { value: "250.00" } });
    fireEvent.change(screen.getByLabelText(/Receipt note/), {
      target: { value: "Paid by parent" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Confirm cash received and close" }));
    await waitFor(() => expect(updated).toHaveBeenCalledOnce());
    const post = fetch.mock.calls.find(([, init]) => init?.method === "POST")!;
    expect(post[0]).toContain("/payment/cash");
    expect(JSON.parse(String(post[1]?.body))).toMatchObject({
      expectedRequestVersion: 4,
      amountCents: 25000,
      receivedBy: "Alex Technician",
      note: "Paid by parent",
      operationKey: expect.any(String),
    });
    expect(post[1]?.headers).toMatchObject({ "X-CSRF-Token": "work-csrf" });
  });
  it("keeps an uncertain cash retry identical and freezes editing", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(true);
    const posts: string[] = [];
    const fetch = vi.fn(async (_path: string, init?: RequestInit) => {
      if (init?.method === "POST") {
        posts.push(String(init.body));
        if (posts.length === 1) throw new TypeError("Connection interrupted");
        return response({ paid: true });
      }
      return response(detail);
    });
    vi.stubGlobal("fetch", fetch);
    mount("staff", <PaymentCard requestId="request-1" version={4} staff onUpdated={vi.fn()} />);
    fireEvent.change(await screen.findByLabelText(/Cash received by/), {
      target: { value: "Alex" },
    });
    fireEvent.change(screen.getByLabelText(/Amount received/), { target: { value: "250" } });
    fireEvent.click(screen.getByRole("button", { name: "Confirm cash received and close" }));
    const retry = await screen.findByRole("button", { name: "Retry cash confirmation" });
    expect(screen.getByLabelText(/Amount received/)).toBeDisabled();
    fireEvent.click(retry);
    await waitFor(() => expect(posts).toHaveLength(2));
    expect(posts[1]).toBe(posts[0]);
  });
  it("shows the server-confirmed receipt and removes payment controls", async () => {
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValue(
          response({
            ...detail,
            canPay: false,
            payment: {
              status: "paid",
              method: "stripe",
              amountCents: 25000,
              paidAt: "2026-11-05T12:00:00Z",
            },
          }),
        ),
    );
    mount("customer", <PaymentCard requestId="request-1" version={5} onUpdated={vi.fn()} />);
    expect(await screen.findByText(/Payment confirmed.*Paid online/)).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Pay online with Stripe" }),
    ).not.toBeInTheDocument();
  });
});
