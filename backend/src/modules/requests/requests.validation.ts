import { z } from "zod";
import { AppError } from "../../middleware/errors.js";
import { createHash } from "node:crypto";
import { requestStatus } from "../../db/schema/requestEnums.js";

export const MB = 1024 * 1024;
export const requestLimits = {
  maxItems: 10,
  maxAttachments: 6,
  imageBytes: 20 * MB,
  videoBytes: 200 * MB,
  totalBytes: 1200 * MB,
};
export const prioritySchema = z.enum(["low", "normal", "high"]);
const cleanText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .refine(
      (value) => !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(value),
      "Remove unsupported characters.",
    );
const requiredText = (max: number) =>
  cleanText(max).refine((value) => value.length > 0, "This field is required.");
export const createRequestSchema = z
  .object({
    submissionKey: z.uuid(),
    categoryIds: z
      .array(
        z
          .string()
          .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/)
          .max(50),
      )
      .min(1)
      .max(10),
    description: requiredText(2000),
    streetAddress: requiredText(250),
    city: requiredText(100),
    postalCode: z
      .string()
      .trim()
      .regex(/^\d{5}(-\d{4})?$/),
    location: z
      .object({
        latitude: z.number().finite().min(-90).max(90),
        longitude: z.number().finite().min(-180).max(180),
        accuracyMeters: z.number().finite().nonnegative().optional(),
      })
      .strict(),
    preferredTiming: z.enum(["soon", "this_week", "planning"]).nullable().default(null),
    priority: prioritySchema.default("normal"),
    attachments: z
      .array(z.object({ uploadIntentId: z.uuid() }).strict())
      .max(6)
      .default([]),
  })
  .strict()
  .superRefine((input, ctx) => {
    if (new Set(input.categoryIds).size !== input.categoryIds.length)
      ctx.addIssue({
        code: "custom",
        path: ["categoryIds"],
        message: "Select each service type only once.",
      });
    if (
      new Set(input.attachments.map((item) => item.uploadIntentId)).size !==
      input.attachments.length
    )
      ctx.addIssue({
        code: "custom",
        path: ["attachments"],
        message: "An attachment can only be included once.",
      });
  });
export type RequestInput = z.infer<typeof createRequestSchema>;
export function requestHash(input: RequestInput) {
  return createHash("sha256").update(JSON.stringify(input)).digest("hex");
}
export const uploadFormats = {
  "image/jpeg": { resourceType: "image", formats: ["jpg", "jpeg"], extensions: ["jpg", "jpeg"] },
  "image/png": { resourceType: "image", formats: ["png"], extensions: ["png"] },
  "image/webp": { resourceType: "image", formats: ["webp"], extensions: ["webp"] },
  "image/gif": { resourceType: "image", formats: ["gif"], extensions: ["gif"] },
  "video/mp4": { resourceType: "video", formats: ["mp4"], extensions: ["mp4"] },
  "video/quicktime": { resourceType: "video", formats: ["mov"], extensions: ["mov"] },
  "video/webm": { resourceType: "video", formats: ["webm"], extensions: ["webm"] },
} as const;
export const uploadInputSchema = z
  .object({
    draftKey: z.uuid(),
    clientFileKey: z.uuid(),
    filename: requiredText(255),
    mimeType: z.enum([
      "image/jpeg",
      "image/png",
      "image/webp",
      "image/gif",
      "video/mp4",
      "video/quicktime",
      "video/webm",
    ]),
    sizeBytes: z.number().int().positive().max(requestLimits.videoBytes),
  })
  .strict()
  .superRefine((input, ctx) => {
    const format = uploadFormats[input.mimeType];
    const extension = input.filename.split(".").at(-1)?.toLowerCase();
    if (!(format.extensions as readonly string[]).includes(extension ?? ""))
      ctx.addIssue({
        code: "custom",
        path: ["filename"],
        message: "The filename and file type must match.",
      });
    if (
      input.sizeBytes >
      (format.resourceType === "image" ? requestLimits.imageBytes : requestLimits.videoBytes)
    )
      ctx.addIssue({
        code: "custom",
        path: ["sizeBytes"],
        message: "Images may be up to 20 MB and videos up to 200 MB.",
      });
  });
export type UploadInput = z.infer<typeof uploadInputSchema>;
export function safeFilename(input: string) {
  return (
    input
      .replace(/\\/g, "/")
      .split("/")
      .at(-1)!
      .replace(/[\r\n\u0000-\u001f\u007f";]/g, "_")
      .slice(0, 255)
      .trim() || "attachment"
  );
}
export type RequestCursor = { createdAt: string; id: string };
export const listQuerySchema = z
  .object({
    status: z.enum(requestStatus.enumValues).optional(),
    group: z.enum(["active", "completed"]).optional(),
    sort: z.enum(["newest", "oldest"]).optional(),
    q: z.string().trim().min(1).max(100).optional(),
    priority: prioritySchema.optional(),
    category: z
      .string()
      .regex(/^[a-z0-9-]+$/)
      .max(50)
      .optional(),
    reference: z
      .string()
      .regex(/^(AV-)?\d{1,18}$/i)
      .optional(),
    from: z.iso.date().optional(),
    to: z.iso.date().optional(),
    limit: z.coerce.number().int().min(1).max(50).default(20),
    cursor: z.string().max(500).optional(),
  })
  .strict()
  .refine((input) => !input.from || !input.to || input.from <= input.to, {
    message: "Choose a valid date range.",
    path: ["to"],
  });
export type RequestFilters = Omit<z.infer<typeof listQuerySchema>, "cursor"> & {
  cursor?: RequestCursor;
};
export function decodeRequestCursor(value?: string): RequestCursor | undefined {
  if (!value) return undefined;
  try {
    return z
      .object({ createdAt: z.iso.datetime(), id: z.uuid() })
      .strict()
      .parse(JSON.parse(Buffer.from(value, "base64url").toString()));
  } catch {
    throw new AppError(400, "INVALID_CURSOR", "Choose a valid request page.");
  }
}
export const encodeRequestCursor = (createdAt: Date, id: string) =>
  Buffer.from(JSON.stringify({ createdAt: createdAt.toISOString(), id })).toString("base64url");
