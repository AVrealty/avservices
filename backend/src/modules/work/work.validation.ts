import { createHash } from "node:crypto";
import { z } from "zod";
const text = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .refine(
      (v) => !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(v),
      "Remove unsupported characters.",
    );
const base = { operationKey: z.uuid(), expectedRequestVersion: z.number().int().positive() };
const entity = { id: z.uuid(), expectedVersion: z.number().int().positive() };
const itemIds = z
  .array(z.uuid())
  .min(1)
  .max(10)
  .refine((ids) => new Set(ids).size === ids.length, "Choose each service once.");
const shared = {
  customerSummary: text(2000).optional(),
  sharedAttachmentIds: z.array(z.uuid()).max(6).default([]),
};
export const workCommand = z
  .discriminatedUnion("action", [
    z.object({ ...base, action: z.literal("service_update"), message: text(2000).min(1) }).strict(),
    z
      .object({
        ...base,
        action: z.literal("cash_report"),
        receivedBy: text(150).min(1),
        note: text(2000),
      })
      .strict(),
    z
      .object({
        ...base,
        action: z.literal("report_save"),
        assignmentId: z.uuid(),
        requestItemIds: itemIds.optional(),
        kind: z.enum(["inspection", "completion"]),
        id: z.uuid().optional(),
        expectedVersion: z.number().int().positive().optional(),
        appointmentId: z.uuid().optional(),
        actualDate: z.iso.date(),
        outcome: z.enum(["completed", "unable"]),
        findings: text(4000),
        recommendations: text(4000),
        parts: text(2000),
        uploadIntentIds: z.array(z.uuid()).max(6).default([]),
        submit: z.boolean(),
      })
      .strict(),
    z
      .object({
        ...base,
        ...entity,
        ...shared,
        action: z.literal("report_review"),
        decision: z.enum(["accept", "changes_requested"]),
        note: text(2000),
      })
      .strict(),
    z
      .object({
        ...base,
        action: z.literal("estimate_save"),
        id: z.uuid().optional(),
        expectedVersion: z.number().int().positive().optional(),
        scope: text(4000).min(1),
        notes: text(2000),
        items: z
          .array(
            z
              .object({
                description: text(300).min(1),
                quantity: z.number().int().min(1).max(1000),
                unitCents: z.number().int().min(0).max(100000000),
              })
              .strict(),
          )
          .min(1)
          .max(50),
        parts: z
          .array(
            z
              .object({
                description: text(300).min(1),
                quantity: z.number().int().min(1).max(1000),
                requestItemId: z.uuid().nullable().optional(),
              })
              .strict(),
          )
          .max(50),
      })
      .strict(),
    z.object({ ...base, ...entity, action: z.literal("estimate_send") }).strict(),
    z
      .object({
        ...base,
        ...entity,
        action: z.literal("estimate_decide"),
        decision: z.enum(["accept", "changes_requested"]),
        note: text(2000),
      })
      .strict(),
    z
      .object({
        ...base,
        ...entity,
        action: z.literal("parts_ready"),
        confirmed: z.literal(true),
        partIds: z.array(z.uuid()).min(1).max(50).optional(),
      })
      .strict(),
    z
      .object({
        ...base,
        ...entity,
        action: z.literal("repair_start"),
        requestItemIds: itemIds.optional(),
      })
      .strict(),
    z
      .object({
        ...base,
        action: z.literal("service_plan"),
        services: z
          .array(z.object({ id: z.uuid(), inspectionRequired: z.boolean() }).strict())
          .min(1)
          .max(10),
      })
      .strict(),
    z
      .object({
        ...base,
        ...entity,
        action: z.literal("completion_share"),
        customerSummary: text(2000).min(1),
        sharedAttachmentIds: z.array(z.uuid()).max(6).default([]),
      })
      .strict(),
    z
      .object({
        ...base,
        ...entity,
        action: z.literal("completion_respond"),
        requestItemIds: itemIds,
        decision: z.enum(["confirmed", "issue_reported"]),
        note: text(2000),
      })
      .strict(),
    z.object({ ...base, action: z.literal("close_request"), note: text(2000) }).strict(),
  ])
  .superRefine((input, context) => {
    if (
      (input.action === "report_save" || input.action === "estimate_save") &&
      Boolean(input.id) !== Boolean(input.expectedVersion)
    )
      context.addIssue({
        code: "custom",
        path: ["expectedVersion"],
        message: "Include the saved draft version when editing it.",
      });
    if (input.action === "report_save" && input.kind === "inspection" && !input.appointmentId)
      context.addIssue({
        code: "custom",
        path: ["appointmentId"],
        message: "Choose the inspection visit.",
      });
  });
export type WorkCommand = z.infer<typeof workCommand>;
export const messageInput = z.object({ operationKey: z.uuid(), body: text(2000).min(1) }).strict();
export const pageQuery = z
  .object({
    page: z.coerce.number().int().min(1).max(10000).default(1),
    limit: z.coerce.number().int().min(1).max(50).default(20),
  })
  .strict();
export const reviewQuery = pageQuery
  .extend({ kind: z.enum(["inspection", "completion"]).default("inspection") })
  .strict();
export const hashCommand = (value: unknown) =>
  createHash("sha256").update(JSON.stringify(value)).digest("hex");
