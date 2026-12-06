import { createHash } from "node:crypto";
import { z } from "zod";
import type { Action } from "./assignments.types.js";

const base = { operationKey: z.uuid(), expectedRequestVersion: z.number().int().positive() };
const version = z.number().int().positive();
const ids = z
  .array(z.uuid())
  .min(1)
  .max(10)
  .refine((ids) => new Set(ids).size === ids.length, "Choose each service once.")
  .transform((ids) => [...ids].sort());
const inspection = { inspectionDate: z.iso.date() };
export const mutationSchemas = {
  assign: z.object({ ...base, technicianId: z.uuid(), requestItemIds: ids }).strict(),
  reassign: z
    .object({ ...base, expectedVersion: version, technicianId: z.uuid(), requestItemIds: ids })
    .strict(),
  end: z.object({ ...base, expectedVersion: version }).strict(),
  schedule: z.object({ ...base, expectedVersion: version, ...inspection }).strict(),
  reschedule: z.object({ ...base, expectedVersion: version, ...inspection }).strict(),
  cancel: z.object({ ...base, expectedVersion: version }).strict(),
} satisfies Record<Action, z.ZodType>;
export const directoryQuery = z
  .object({
    technicianId: z.uuid().optional(),
    search: z.string().trim().max(100).default(""),
    page: z.coerce.number().int().min(1).max(10000).default(1),
    limit: z.coerce.number().int().min(1).max(50).default(20),
    eligibleOnly: z
      .enum(["true", "false"])
      .default("true")
      .transform((value) => value === "true"),
    includeDetails: z
      .enum(["true", "false"])
      .optional()
      .transform((value) => value === "true"),
  })
  .strict();
export const appointmentQuery = z
  .object({
    from: z.iso.date(),
    to: z.iso.date(),
    technicianId: z.uuid().optional(),
    page: z.coerce.number().int().min(1).max(10000).default(1),
    limit: z.coerce.number().int().min(1).max(50).default(20),
  })
  .strict()
  .refine(
    (value) =>
      value.to >= value.from &&
      new Date(value.to).getTime() - new Date(value.from).getTime() < 93 * 86_400_000,
    { path: ["to"], message: "Choose a range of up to 93 days." },
  );
export const assignmentQuery = z
  .object({
    search: z.string().trim().max(100).default(""),
    technicianId: z.uuid().optional(),
    status: z.enum(["active", "ended"]).optional(),
    page: z.coerce.number().int().min(1).max(10000).default(1),
    limit: z.coerce.number().int().min(1).max(50).default(20),
  })
  .strict();
export const mutationHash = (action: Action, targetId: string, input: unknown) =>
  createHash("sha256").update(JSON.stringify({ action, targetId, input })).digest("hex");
