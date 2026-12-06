import { apiUrl } from "@/config/api";

export type Role = "customer" | "technician" | "staff" | "admin";
export type AuthUser = {
  id: string;
  fullName: string;
  email: string;
  phone: string | null;
  secondaryPhone?: string | null;
  avatarUrl: string | null;
  role: Role;
  emailVerified: boolean;
  emailVerificationRequired?: boolean;
  technicianStatus?: "unverified" | "verified";
};
export type Session = {
  user: AuthUser;
  csrfToken: string;
  dashboardPath: string;
  passwordChangeRequired?: boolean;
  nextPath?: string;
};
export const sessionDestination = (session: Session) =>
  session.passwordChangeRequired
    ? "/change-password"
    : ["customer", "technician"].includes(session.user.role)
      ? "/"
      : dashboardPath(session.user.role);
export type Dashboard = { user: AuthUser; message: string; verificationMessage?: string };
export class ApiError extends Error {
  constructor(
    public code: string,
    message: string,
    public status: number,
    public requestId?: string,
  ) {
    super(message);
  }
}

export async function api<T>(
  path: string,
  options: { body?: unknown; csrfToken?: string; file?: File } = {},
): Promise<T> {
  const controller = new AbortController(),
    timeout = window.setTimeout(() => controller.abort(), options.file ? 60_000 : 30_000);
  try {
    const response = await fetch(apiUrl(path), {
      method: options.body === undefined && !options.file ? "GET" : "POST",
      credentials: "include",
      signal: controller.signal,
      headers: {
        ...(options.file
          ? { "Content-Type": options.file.type }
          : options.body === undefined
            ? {}
            : { "Content-Type": "application/json" }),
        ...(options.csrfToken ? { "X-CSRF-Token": options.csrfToken } : {}),
      },
      ...(options.file
        ? { body: options.file }
        : options.body === undefined
          ? {}
          : { body: JSON.stringify(options.body) }),
    });
    if (response.status === 204) return undefined as T;
    const data = await response.json().catch(() => null);
    const requestId = response.headers?.get("X-Request-ID") ?? data?.error?.requestId;
    if (!response.ok)
      throw new ApiError(
        data?.error?.code ?? "REQUEST_FAILED",
        data?.error?.message ?? "The request failed. Please try again.",
        response.status,
        typeof requestId === "string" ? requestId : undefined,
      );
    if (!data)
      throw new ApiError(
        "INVALID_RESPONSE",
        "The service returned an unexpected response. Please try again.",
        502,
      );
    return data as T;
  } catch (error) {
    const signedOutSessionCheck =
      path.split(/[?#]/)[0] === "/auth/me" &&
      options.body === undefined &&
      !options.file &&
      error instanceof ApiError &&
      error.status === 401 &&
      error.code === "UNAUTHENTICATED";
    if (import.meta.env.DEV && import.meta.env.MODE !== "test" && !signedOutSessionCheck) {
      console.error(
        "API request failed",
        {
          method: options.body === undefined && !options.file ? "GET" : "POST",
          path: path.split(/[?#]/)[0],
          ...(error instanceof ApiError
            ? {
                status: error.status,
                code: error.code,
                message: error.message,
                ...(error.requestId ? { requestId: error.requestId } : {}),
              }
            : {}),
        },
        error,
      );
    }
    if (error instanceof ApiError) throw error;
    throw new ApiError(
      "NETWORK_ERROR",
      "Unable to reach the service. Check your connection and try again.",
      0,
    );
  } finally {
    window.clearTimeout(timeout);
  }
}
export const errorMessage = (error: unknown) =>
  error instanceof Error ? error.message : "Please try again.";
export const authErrorTone = (error: unknown): "error" | "warning" =>
  error instanceof ApiError &&
  ["EMAIL_NOT_VERIFIED", "RATE_LIMITED", "GOOGLE_NOT_CONFIGURED", "AUTH_BUSY"].includes(error.code)
    ? "warning"
    : "error";
export const dashboardPath = (role: Role) =>
  role === "technician" ? "/technician/jobs" : `/${role}/dashboard`;
