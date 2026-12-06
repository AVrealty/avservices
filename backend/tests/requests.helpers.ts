import { randomUUID } from "node:crypto";
import request from "supertest";
import { vi } from "vitest";
import { createApp } from "../src/app.js";
import { AuthService } from "../src/modules/auth/auth.service.js";
import type { Principal, Role, User } from "../src/modules/auth/auth.types.js";
import { RequestsService } from "../src/modules/requests/requests.service.js";
import type {
  Intent,
  RequestRow,
  RequestsRepository,
  RequestMediaProvider,
} from "../src/modules/requests/requests.types.js";
import { MemoryRepository, testConfig } from "./helpers.js";
import type { AssignmentsRepository } from "../src/modules/assignments/assignments.types.js";
import { AssignmentsService } from "../src/modules/assignments/assignments.service.js";
import { WorkService } from "../src/modules/work/work.service.js";
import type { WorkRepository } from "../src/modules/work/work.repository.js";
import type { createNotificationsRepository } from "../src/modules/notifications/notifications.repository.js";

export const now = new Date("2026-11-03T10:00:00Z");
export function makeUser(role: Role = "customer"): User {
  const id = randomUUID();
  return {
    id,
    fullName: "Request Member",
    email: `${id}@example.test`,
    phone: null,
    secondaryPhone: null,
    avatarAssetId: null,
    role,
    accountStatus: "active",
    emailVerifiedAt: now,
    createdBy: null,
    lastLoginAt: null,
    createdAt: now,
    updatedAt: now,
  };
}
export function makePrincipal(role: Role = "customer"): Principal {
  return { user: makeUser(role), sessionId: randomUUID(), technicianStatus: null };
}
export function makeInput() {
  return {
    submissionKey: randomUUID(),
    categoryIds: ["appliances", "electrical"],
    description: "Repair the refrigerator and replace the electrical panel.",
    streetAddress: "123 Example St",
    city: "San Antonio",
    postalCode: "78253",
    location: { latitude: 29.42, longitude: -98.49 },
    preferredTiming: null,
    priority: "high" as const,
    attachments: [],
  };
}
export function makeRow(customerId: string = randomUUID()): RequestRow {
  return {
    id: randomUUID(),
    requestNumber: 1n,
    customerId,
    submissionKey: randomUUID(),
    payloadHash: "a".repeat(64),
    description: "Repair the refrigerator and replace the electrical panel.",
    notes: null,
    streetAddress: "123 Example St",
    city: "San Antonio",
    stateCode: "TX",
    countryCode: "US",
    postalCode: "78253",
    latitude: 29.42,
    longitude: -98.49,
    locationAccuracyMeters: null,
    preferredTiming: null,
    status: "submitted",
    priority: "high",
    version: 1,
    createdAt: now,
    updatedAt: now,
  };
}
export function makeIntent(): Intent {
  const id = randomUUID(),
    uploadedBy = randomUUID();
  return {
    id,
    uploadedBy,
    draftKey: randomUUID(),
    purpose: "intake",
    assignmentId: null,
    clientFileKey: randomUUID(),
    publicId: `av-services/requests/${uploadedBy}/${id}`,
    resourceType: "video",
    originalFilename: "heater.mp4",
    declaredMimeType: "video/mp4",
    declaredSizeBytes: 200 * 1024 * 1024,
    state: "issued",
    mediaAssetId: null,
    expiresAt: new Date(now.getTime() + 3_600_000),
    nextCleanupAt: new Date(now.getTime() + 4_200_000),
    createdAt: now,
    updatedAt: now,
  };
}
export function requestMocks() {
  const repo = {
    categories: vi
      .fn<RequestsRepository["categories"]>()
      .mockResolvedValue([{ id: "electrical", name: "Electrical" }]),
    create: vi
      .fn<RequestsRepository["create"]>()
      .mockResolvedValue({ request: makeRow(), replayed: false }),
    list: vi.fn<RequestsRepository["list"]>().mockResolvedValue({ requests: [], nextCursor: null }),
    detail: vi.fn<RequestsRepository["detail"]>().mockResolvedValue(null),
    summary: vi
      .fn<RequestsRepository["summary"]>()
      .mockResolvedValue({ total: 0, submitted: 0, underReview: 0, highPriority: 0 }),
    review: vi.fn<RequestsRepository["review"]>().mockResolvedValue(undefined),
    attachment: vi.fn<RequestsRepository["attachment"]>().mockResolvedValue(null),
    issueUpload: vi.fn<RequestsRepository["issueUpload"]>().mockResolvedValue(makeIntent()),
    getUpload: vi.fn<RequestsRepository["getUpload"]>().mockResolvedValue(makeIntent()),
    completeUpload: vi
      .fn<RequestsRepository["completeUpload"]>()
      .mockResolvedValue({ ...makeIntent(), state: "ready" }),
    discardUpload: vi.fn<RequestsRepository["discardUpload"]>().mockResolvedValue(undefined),
    cleanupCandidates: vi.fn<RequestsRepository["cleanupCandidates"]>().mockResolvedValue([]),
    finishCleanup: vi.fn<RequestsRepository["finishCleanup"]>().mockResolvedValue(undefined),
  } satisfies RequestsRepository;
  const provider = {
    sign: vi
      .fn<RequestMediaProvider["sign"]>()
      .mockReturnValue({ url: "https://api.cloudinary.com/v1_1/test/video/upload", fields: {} }),
    verify: vi.fn<RequestMediaProvider["verify"]>(),
    destroy: vi.fn<RequestMediaProvider["destroy"]>().mockResolvedValue(undefined),
    read: vi.fn<RequestMediaProvider["read"]>(),
  } satisfies RequestMediaProvider;
  return {
    repo,
    provider,
    service: new RequestsService(repo, provider, ["staff@example.test"], () => now),
  };
}
export async function requestHarness(
  assignments?: AssignmentsRepository,
  features: {
    work?: WorkRepository;
    payments?: import("../src/modules/payments/payments.service.js").PaymentsService;
    notifications?: ReturnType<typeof createNotificationsRepository>;
  } = {},
) {
  const authRepo = new MemoryRepository(),
    mocks = requestMocks();
  const auth = new AuthService(
    authRepo,
    {
      hash: async (password) => password,
      verify: async (hash, password) => hash === password,
      needsRehash: () => false,
    },
    { sendVerification: vi.fn(), sendPasswordReset: vi.fn(), sendStaffCredentials: vi.fn() },
    testConfig().CSRF_SECRET,
  );
  const app = createApp(testConfig(), auth, null, undefined, {
    requests: mocks.service,
    payments: features.payments,
    ...(features.work
      ? {
          work: new WorkService(
            features.work,
            mocks.service,
            mocks.repo,
            mocks.provider,
            () => now,
          ),
        }
      : {}),
    ...(features.notifications ? { notifications: features.notifications } : {}),
    ...(assignments
      ? { assignments: new AssignmentsService(assignments, mocks.service, () => now) }
      : {}),
  });
  async function login(role: Role) {
    const user = makeUser(role);
    authRepo.users.set(user.id, user);
    authRepo.identities.set(user.id, { provider: "password", passwordHash: "RequestPassword123" });
    if (role === "technician") authRepo.technicians.set(user.id, "unverified");
    const result = await request(app)
      .post("/api/v1/auth/login")
      .set("Origin", "http://localhost:5173")
      .send({ email: user.email, password: "RequestPassword123" });
    return {
      user,
      cookie: (result.headers["set-cookie"] as unknown as string[])[0].split(";")[0],
      csrf: result.body.csrfToken as string,
    };
  }
  return { ...mocks, authRepo, app, login };
}
