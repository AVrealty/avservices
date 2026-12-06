import { beforeEach, describe, expect, it, vi } from "vitest";
import { uploadRequestAttachment } from "../src/services/requestUploads";
import type { RequestAttachment } from "../src/types/serviceRequest";

function response(body: unknown, status = 200) {
  return { ok: status >= 200 && status < 300, status, json: async () => body } as Response;
}
const requests: FakeXHR[] = [];
class FakeXHR {
  status = 200;
  timeout = 0;
  headers: Record<string, string> = {};
  upload: {
    onprogress?: (event: { lengthComputable: boolean; loaded: number; total: number }) => void;
  } = {};
  onload?: () => void;
  onerror?: () => void;
  ontimeout?: () => void;
  body?: FormData;
  open = vi.fn();
  abort = vi.fn();
  setRequestHeader(name: string, value: string) {
    this.headers[name] = value;
  }
  send(body: FormData) {
    this.body = body;
    requests.push(this);
    queueMicrotask(() => this.onload?.());
  }
}
function attachment(size: number): RequestAttachment {
  const file = new File(["video"], "heater.mp4", { type: "video/mp4" });
  Object.defineProperty(file, "size", { value: size });
  return { id: crypto.randomUUID(), kind: "video", file };
}
beforeEach(() => {
  requests.length = 0;
  vi.stubGlobal("XMLHttpRequest", FakeXHR);
});
describe("direct request upload", () => {
  it("uses report-scoped issue and completion endpoints for report evidence", async () => {
    const id = crypto.randomUUID(),
      draftId = crypto.randomUUID();
    const fetch = vi.fn(async (path: string) =>
      response(
        path.endsWith("/complete")
          ? { id, state: "ready" }
          : {
              id,
              state: "issued",
              upload: {
                url: "https://api.cloudinary.com/v1_1/test/video/upload",
                fields: { type: "authenticated" },
              },
            },
      ),
    );
    vi.stubGlobal("fetch", fetch);
    await expect(
      uploadRequestAttachment(
        attachment(10),
        draftId,
        "report-csrf",
        new AbortController().signal,
        vi.fn(),
        vi.fn(),
        "/service-work/uploads",
      ),
    ).resolves.toBe(id);
    expect(fetch.mock.calls.map(([path]) => path)).toEqual([
      "/api/v1/service-work/uploads",
      `/api/v1/service-work/uploads/${id}/complete`,
    ]);
    expect(JSON.parse(String(vi.mocked(globalThis.fetch).mock.calls[0][1]?.body))).toMatchObject({
      draftKey: draftId,
    });
    expect(vi.mocked(globalThis.fetch).mock.calls[1][1]?.headers).toMatchObject({
      "X-CSRF-Token": "report-csrf",
    });
  });
  it("chunks a 200 MB video and verifies it independently after the final chunk", async () => {
    const id = crypto.randomUUID(),
      file = attachment(200 * 1024 * 1024);
    const fetch = vi.fn(async (path: string) =>
      response(
        path.endsWith("/complete")
          ? { id, state: "ready" }
          : {
              id,
              state: "issued",
              upload: {
                url: "https://api.cloudinary.com/v1_1/test/video/upload",
                fields: { signature: "signed", type: "authenticated" },
              },
            },
      ),
    );
    vi.stubGlobal("fetch", fetch);
    const progress = vi.fn(),
      remember = vi.fn();
    expect(
      await uploadRequestAttachment(
        file,
        crypto.randomUUID(),
        "csrf",
        new AbortController().signal,
        remember,
        progress,
      ),
    ).toBe(id);
    expect(requests).toHaveLength(34);
    expect(requests[0].headers["Content-Range"]).toBe(`bytes 0-6291455/${file.file.size}`);
    expect(requests.at(-1)!.headers["Content-Range"]).toBe(
      `bytes 207618048-209715199/${file.file.size}`,
    );
    expect(new Set(requests.map((entry) => entry.headers["X-Unique-Upload-Id"])).size).toBe(1);
    expect(requests[0].body!.get("type")).toBe("authenticated");
    expect(fetch.mock.calls.map(([path]) => path)).toEqual([
      "/api/v1/request-uploads",
      `/api/v1/request-uploads/${id}/complete`,
    ]);
    expect(remember).toHaveBeenCalledWith(id);
    expect(progress).toHaveBeenLastCalledWith(100);
  });
  it("recovers a completed prior upload without uploading the file twice", async () => {
    const id = crypto.randomUUID(),
      fetch = vi.fn().mockResolvedValue(response({ id, state: "ready" }));
    vi.stubGlobal("fetch", fetch);
    expect(
      await uploadRequestAttachment(
        { ...attachment(10), uploadIntentId: id },
        crypto.randomUUID(),
        "csrf",
        new AbortController().signal,
        vi.fn(),
        vi.fn(),
      ),
    ).toBe(id);
    expect(requests).toHaveLength(0);
    expect(fetch).toHaveBeenCalledOnce();
  });
  it("does not upload after cancellation or accept an untrusted upload endpoint", async () => {
    const controller = new AbortController();
    controller.abort();
    const fetch = vi.fn().mockResolvedValue(
      response({
        id: "intent",
        upload: { url: "https://api.cloudinary.com/v1_1/test/video/upload", fields: {} },
      }),
    );
    vi.stubGlobal("fetch", fetch);
    await expect(
      uploadRequestAttachment(
        attachment(10),
        crypto.randomUUID(),
        "csrf",
        controller.signal,
        vi.fn(),
        vi.fn(),
      ),
    ).rejects.toMatchObject({ name: "AbortError" });
    expect(requests).toHaveLength(0);
    fetch.mockResolvedValueOnce(
      response({ id: "intent", upload: { url: "https://untrusted.test/upload", fields: {} } }),
    );
    await expect(
      uploadRequestAttachment(
        attachment(10),
        crypto.randomUUID(),
        "csrf",
        new AbortController().signal,
        vi.fn(),
        vi.fn(),
      ),
    ).rejects.toThrow(/destination/);
    expect(requests).toHaveLength(0);
  });
});
