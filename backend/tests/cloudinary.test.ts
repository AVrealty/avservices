import { createHash } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import {
  createImageService,
  avatarUrl,
  cloudinarySignature,
} from "../src/services/media/cloudinary.service.js";
import { parseEnv } from "../src/config/env.js";
import { testConfig } from "./helpers.js";

const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAAB", "base64");
const config = () => ({
  ...testConfig(),
  CLOUDINARY_CLOUD_NAME: "test-cloud",
  CLOUDINARY_API_KEY: "test-key",
  CLOUDINARY_API_SECRET: "test-media-secret",
});
describe("Cloudinary image adapter", () => {
  it("signs all upload parameters on the backend without putting credentials in URLs", async () => {
    const send = vi.fn<typeof fetch>(async (_url, options) => {
      const form = options!.body as FormData;
      expect(form.get("overwrite")).toBe("false");
      expect(form.get("allowed_formats")).toBe("jpg,png,webp");
      expect(form.get("transformation")).toBe("c_limit,w_1024,h_1024");
      expect(form.get("file")).toBeInstanceOf(Blob);
      const fields = Object.fromEntries(
        [...form.entries()].filter(([key]) => !["signature", "api_key", "file"].includes(key)),
      ) as Record<string, string>;
      expect(form.get("signature")).toBe(
        cloudinarySignature(fields, config().CLOUDINARY_API_SECRET),
      );
      return new Response(
        JSON.stringify({
          asset_id: "cloud-asset",
          public_id: form.get("public_id"),
          bytes: 100,
          format: "png",
          resource_type: "image",
          type: "upload",
        }),
      );
    });
    const image = await createImageService(config(), send).upload("account-id", png, "image/png");
    expect(image.publicId).toMatch(/^av-services\/avatars\/account-id\//);
    expect(image.sizeBytes).toBe(100n);
    expect(send.mock.calls[0][0]).toBe("https://api.cloudinary.com/v1_1/test-cloud/image/upload");
    expect(String(send.mock.calls[0][0])).not.toContain("test-key");
  });
  it("matches the documented sorted-parameter signature format", () => {
    expect(cloudinarySignature({ timestamp: "123", public_id: "profile" }, "secret")).toBe(
      createHash("sha1").update("public_id=profile&timestamp=123secret").digest("hex"),
    );
  });
  it("validates response resource type/size and attempts cleanup for a rejected response", async () => {
    const send = vi.fn<typeof fetch>(async (url, options) => {
      if (String(url).endsWith("/destroy")) return new Response(JSON.stringify({ result: "ok" }));
      return new Response(
        JSON.stringify({
          asset_id: "bad",
          public_id: (options!.body as FormData).get("public_id"),
          bytes: 6 * 1024 * 1024,
          format: "png",
          resource_type: "image",
          type: "upload",
        }),
      );
    });
    await expect(
      createImageService(config(), send).upload("account", png, "image/png"),
    ).rejects.toMatchObject({ code: "INVALID_MEDIA_RESPONSE" });
    expect(send).toHaveBeenCalledTimes(2);
    const deletion = send.mock.calls[1][1]!.body as FormData;
    expect(deletion.get("invalidate")).toBe("true");
  });
  it("keeps text-profile updates usable without configured media and rejects partial configuration", async () => {
    const send = vi.fn<typeof fetch>();
    const service = createImageService(testConfig(), send);
    expect(service.configured).toBe(false);
    await expect(service.upload("user", png, "image/png")).rejects.toMatchObject({
      code: "MEDIA_NOT_CONFIGURED",
    });
    expect(send).not.toHaveBeenCalled();
    expect(() =>
      parseEnv({
        ...Object.fromEntries(
          Object.entries(testConfig()).map(([key, value]) => [key, String(value)]),
        ),
        CLOUDINARY_CLOUD_NAME: "test-cloud",
      }),
    ).toThrow(/CLOUDINARY/);
  });
  it("derives a Cloudinary image URL only when the environment and public ID exist", () => {
    expect(avatarUrl(undefined, "picture")).toBeNull();
    expect(avatarUrl("test-cloud", null)).toBeNull();
    expect(avatarUrl("test-cloud", "profiles/name with spaces")).toContain(
      "profiles/name%20with%20spaces",
    );
  });
});
