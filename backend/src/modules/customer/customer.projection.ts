import { and, eq } from "drizzle-orm";
import { mediaAssets, users } from "../../db/schema/index.js";
import { avatarUrl } from "../../services/media/cloudinary.service.js";
import type { WorkSnapshot } from "../work/work.snapshot.js";
import {
  completionFor,
  responseFor,
  servicePartsReady,
  serviceStarted,
  inspectionReadyFor,
} from "../work/work.snapshot.js";

export const reference = (number: bigint) => `AV-${number.toString().padStart(6, "0")}`;
export const avatarJoin = and(
  eq(mediaAssets.id, users.avatarAssetId),
  eq(mediaAssets.uploadedBy, users.id),
  eq(mediaAssets.status, "ready"),
  eq(mediaAssets.resourceType, "image"),
  eq(mediaAssets.deliveryType, "upload"),
);
export const picture = (cloudName: string | undefined, publicId: string | null) =>
  avatarUrl(cloudName, publicId);

export function customerServices(snapshot: WorkSnapshot, names: { id: string; name: string }[]) {
  return snapshot.selected.map((item) => ({
    id: item.id,
    name: names.find((row) => row.id === item.id)?.name ?? "Service",
    inspectionRequired: item.inspectionRequired,
    inspectionComplete: inspectionReadyFor(snapshot, item.id),
    assigned: snapshot.items.some((scope) => scope.requestItemId === item.id),
    workStarted: serviceStarted(snapshot, item.id),
    partsReady: servicePartsReady(snapshot, item.id),
    completionStatus: completionFor(snapshot, item.id)?.status ?? null,
    customerDecision: responseFor(snapshot, item.id)?.decision ?? null,
    customerNote: responseFor(snapshot, item.id)?.note ?? null,
    canStart: false,
    canReport: false,
  }));
}
