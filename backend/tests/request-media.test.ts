import { v2 as cloudinary } from "cloudinary";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createRequestMediaProvider } from "../src/services/media/request-media.provider.js";
import { cloudinarySignature } from "../src/services/media/cloudinary.service.js";
import { makeIntent, now } from "./requests.helpers.js";
import { testConfig } from "./helpers.js";

const config = () => ({
  ...testConfig(),
  CLOUDINARY_CLOUD_NAME: "test-cloud",
  CLOUDINARY_API_KEY: "test-key",
  CLOUDINARY_API_SECRET: "test-secret",
  CLOUDINARY_REQUEST_IMAGE_PRESET: "request-images",
  CLOUDINARY_REQUEST_VIDEO_PRESET: "request-videos",
});
afterEach(() => vi.restoreAllMocks());
describe("private request media provider", () => {
  it("signs immutable authenticated uploads with the configured preset without exposing secrets", () => {
    const intent = makeIntent(),
      result = createRequestMediaProvider(config()).sign(intent);
    const { signature, api_key, ...fields } = result.fields;
    expect(fields).toMatchObject({
      public_id: intent.publicId,
      type: "authenticated",
      overwrite: "false",
      upload_preset: "request-videos",
      allowed_formats: "mp4",
    });
    expect(signature).toBe(cloudinarySignature(fields, config().CLOUDINARY_API_SECRET));
    expect(api_key).toBe("test-key");
    expect(JSON.stringify(result)).not.toContain("test-secret");
    expect(() => createRequestMediaProvider(testConfig()).sign(intent)).toThrow(
      /temporarily unavailable/,
    );
  });
  it.each(["image", "video"] as const)(
    "signs private %s uploads when optional presets are absent",
    (resourceType) => {
      const intent = {
        ...makeIntent(),
        resourceType,
        declaredMimeType: resourceType === "image" ? "image/png" : "video/mp4",
      };
      for (const missing of [undefined, "", "   "]) {
        const result = createRequestMediaProvider({
          ...config(),
          CLOUDINARY_REQUEST_IMAGE_PRESET: missing,
          CLOUDINARY_REQUEST_VIDEO_PRESET: missing,
        }).sign(intent);
        const { signature, api_key, ...fields } = result.fields;
        expect(result.url).toBe(
          `https://api.cloudinary.com/v1_1/test-cloud/${resourceType}/upload`,
        );
        expect(fields).not.toHaveProperty("upload_preset");
        expect(fields).toMatchObject({
          public_id: intent.publicId,
          type: "authenticated",
          overwrite: "false",
          allowed_formats: resourceType === "image" ? "png" : "mp4",
        });
        expect(signature).toBe(cloudinarySignature(fields, config().CLOUDINARY_API_SECRET));
        expect(api_key).toBe("test-key");
      }
    },
  );
  it("independently verifies ownership, authenticated delivery, format, dimensions and actual bytes", async () => {
    const intent = makeIntent(),
      provider = createRequestMediaProvider(config());
    const valid = {
      asset_id: "cloud-id",
      public_id: intent.publicId,
      resource_type: "video",
      type: "authenticated",
      bytes: intent.declaredSizeBytes,
      format: "mp4",
      width: 1920,
      height: 1080,
    };
    const lookup = vi.spyOn(cloudinary.api, "resource").mockResolvedValue(valid);
    expect(await provider.verify(intent)).toMatchObject({
      sizeBytes: BigInt(intent.declaredSizeBytes),
      resourceType: "video",
    });
    expect(lookup).toHaveBeenCalledWith(
      intent.publicId,
      expect.objectContaining({ resource_type: "video", type: "authenticated" }),
    );
    for (const invalid of [
      { public_id: "someone-elses-file" },
      { resource_type: "image" },
      { type: "upload" },
      { format: "exe" },
      { bytes: intent.declaredSizeBytes + 1 },
      { width: 0 },
      { height: undefined },
    ]) {
      lookup.mockResolvedValueOnce({ ...valid, ...invalid });
      await expect(provider.verify(intent)).rejects.toMatchObject({
        status: 400,
        code: "INVALID_UPLOAD",
      });
    }
    lookup.mockRejectedValueOnce(new Error("Provider offline"));
    await expect(provider.verify(intent)).rejects.toMatchObject({ status: 503 });
  });
  it("keeps signed delivery on the backend and forwards a single byte range", async () => {
    const intent = makeIntent(),
      send = vi.fn<typeof fetch>().mockResolvedValue(new Response("abc", { status: 206 }));
    const provider = createRequestMediaProvider(config(), send);
    const asset = {
      id: intent.id,
      uploadedBy: intent.uploadedBy,
      cloudinaryAssetId: "cloud-id",
      publicId: intent.publicId,
      resourceType: "video",
      deliveryType: "authenticated",
      mimeType: "video/mp4",
      sizeBytes: 3n,
      status: "ready" as const,
      createdAt: now,
      deletedAt: null,
    };
    expect((await provider.read(asset, "bytes=0-2")).status).toBe(206);
    expect(String(send.mock.calls[0][0])).toMatch(
      /^https:\/\/res\.cloudinary\.com\/test-cloud\/video\/authenticated\/s--/,
    );
    expect(send.mock.calls[0][1]).toMatchObject({
      redirect: "error",
      headers: { Range: "bytes=0-2" },
    });
    await expect(
      provider.read({ ...asset, publicId: "https://untrusted.test/file" }),
    ).rejects.toMatchObject({ status: 404 });
    await expect(provider.read({ ...asset, deliveryType: "upload" })).rejects.toMatchObject({
      status: 404,
    });
    send.mockResolvedValueOnce(new Response("no", { status: 404 }));
    await expect(provider.read(asset)).rejects.toMatchObject({ status: 503 });
  });
  it("reconciles every resource endpoint and retains failed cleanup for retry", async () => {
    const destroy = vi
      .spyOn(cloudinary.uploader, "destroy")
      .mockResolvedValue({ result: "not found" });
    const provider = createRequestMediaProvider(config()),
      intent = makeIntent();
    await provider.destroy(intent);
    expect(
      destroy.mock.calls.map(
        (call) => (call[1] as unknown as { resource_type: string }).resource_type,
      ),
    ).toEqual(["image", "video", "raw"]);
    destroy.mockResolvedValueOnce({ result: "unexpected" });
    await expect(provider.destroy(intent)).rejects.toMatchObject({ status: 503 });
  });
});
