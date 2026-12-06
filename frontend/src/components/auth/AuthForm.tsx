import googleIcon from "@/assets/images/google-g.png";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { lazy, Suspense, useRef, useState } from "react";
import { Icon } from "@/components/common/Icon";
import { isServiceRequestAuthFlow, serviceRequestAuthPath } from "@/utils/serviceRequestFlow";
import {
  api,
  ApiError,
  authErrorTone,
  sessionDestination,
  errorMessage,
  type Session,
} from "@/services/auth";
import { AuthNotice, type AuthNoticeTone } from "@/components/auth/AuthNotice";

const PhoneNumberField = lazy(() =>
  import("@/components/common/PhoneNumberField").then((module) => ({
    default: module.PhoneNumberField,
  })),
);

const inputClass =
  "h-12 w-full min-w-0 rounded border border-slate-300 bg-white px-3 text-base text-navy placeholder:text-slate-500 focus:border-slate-500";
const labelClass = "mb-2 block text-sm font-medium";

export function AuthForm({ mode }: { mode: "login" | "register" }) {
  const register = mode === "register";
  const [params] = useSearchParams();
  const requestFlow = isServiceRequestAuthFlow(params);
  const navigate = useNavigate();
  const [role, setRole] = useState("customer");
  const [visible, setVisible] = useState(false);
  const [feedback, setFeedback] = useState<{ tone: AuthNoticeTone; message: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [needsVerification, setNeedsVerification] = useState(false);
  const [registrationConflict, setRegistrationConflict] = useState<"google" | "password" | null>(
    null,
  );
  const [verificationEmail, setVerificationEmail] = useState("");
  const [confirmGoogle, setConfirmGoogle] = useState(false);
  const password = useRef<HTMLInputElement>(null);
  const confirmation = useRef<HTMLInputElement>(null);
  function checkConfirmation() {
    confirmation.current?.setCustomValidity(
      confirmation.current.value !== password.current?.value ? "Passwords must match." : "",
    );
  }
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const fields = new FormData(event.currentTarget);
    setVerificationEmail(
      String(fields.get("email") ?? "")
        .trim()
        .toLowerCase(),
    );
    setBusy(true);
    setFeedback(null);
    setConfirmGoogle(false);
    setNeedsVerification(false);
    setRegistrationConflict(null);
    try {
      if (register) {
        const phone = String(fields.get("phone") ?? "").trim();
        await api<{ message: string }>("/auth/register", {
          body: {
            fullName: fields.get("fullName"),
            email: fields.get("email"),
            password: fields.get("password"),
            role: requestFlow ? "customer" : role,
            ...(phone ? { phone } : {}),
          },
        });
        navigate("/verify-email", {
          replace: true,
          state: {
            email: String(fields.get("email") ?? "")
              .trim()
              .toLowerCase(),
          },
        });
      } else {
        const result = await api<Session>("/auth/login", {
          body: { email: fields.get("email"), password: fields.get("password") },
        });
        navigate(sessionDestination(result), { replace: true });
      }
    } catch (error) {
      setFeedback({ tone: authErrorTone(error), message: errorMessage(error) });
      setNeedsVerification(error instanceof ApiError && error.code === "EMAIL_NOT_VERIFIED");
      if (error instanceof ApiError) {
        if (error.code === "EMAIL_REGISTERED_WITH_GOOGLE") setRegistrationConflict("google");
        else if (error.code === "EMAIL_ALREADY_REGISTERED") setRegistrationConflict("password");
      }
    } finally {
      setBusy(false);
    }
  }
  async function google(intent: "login" | "register" = register ? "register" : "login") {
    if (busy) return;
    if (requestFlow && !confirmGoogle) {
      setConfirmGoogle(true);
      setFeedback({
        tone: "warning",
        message:
          "Google sign-in leaves this page. Your current service request details and attachments will be cleared. Select the button again to continue.",
      });
      return;
    }
    setBusy(true);
    setFeedback(null);
    try {
      const result = await api<{ url: string }>("/auth/google/start", {
        body:
          intent === "register"
            ? {
                intent: "register",
                role: requestFlow ? "customer" : role,
                serviceRequest: requestFlow,
              }
            : { intent: "login" },
      });
      const url = new URL(result.url);
      if (url.origin !== "https://accounts.google.com")
        throw new Error("Unexpected sign-in destination.");
      window.location.assign(url.href);
    } catch (error) {
      setFeedback({ tone: authErrorTone(error), message: errorMessage(error) });
      setBusy(false);
    }
  }
  return (
    <>
      {feedback && (
        <AuthNotice tone={feedback.tone} message={feedback.message} autoFocus className="mt-6">
          {registrationConflict === "google" ? (
            <button
              type="button"
              disabled={busy}
              onClick={() => void google("login")}
              className="font-semibold underline disabled:opacity-60"
            >
              Log in with Google
            </button>
          ) : registrationConflict === "password" ? (
            <Link
              to={requestFlow ? serviceRequestAuthPath("login") : "/login"}
              className="font-semibold underline"
            >
              Log in to your existing account
            </Link>
          ) : needsVerification ? (
            <Link
              to="/verify-email"
              state={{ email: verificationEmail }}
              className="font-semibold underline"
            >
              Enter verification code
            </Link>
          ) : null}
        </AuthNotice>
      )}
      <form className="mt-6" aria-busy={busy} onSubmit={submit}>
        {register && requestFlow && (
          <p className="mb-6 rounded border border-line bg-paper p-4 text-sm">
            <strong className="font-medium text-navy">Customer account</strong> · For requesting
            repairs and home maintenance.
          </p>
        )}
        {register && !requestFlow && (
          <fieldset id="account-type" className="mb-6 min-w-0 scroll-mt-32">
            <legend className="mb-3 text-sm font-medium">I’m joining as a</legend>
            <div className="grid grid-cols-2 gap-3">
              {[
                {
                  value: "customer",
                  title: "Customer",
                  subtitle: "Care for my home",
                  icon: "home",
                },
                {
                  value: "technician",
                  title: "Technician",
                  subtitle: "Work with the team",
                  icon: "tool",
                },
              ].map((option) => (
                <label
                  key={option.value}
                  className={`relative flex cursor-pointer flex-col rounded border p-4 has-focus-visible:outline-2 has-focus-visible:outline-offset-4 has-focus-visible:outline-sky-700 ${role === option.value ? "border-brand bg-rose-50/60" : "border-slate-300"}`}
                >
                  <input
                    type="radio"
                    name="role"
                    value={option.value}
                    checked={role === option.value}
                    onChange={() => {
                      setRole(option.value);
                      setFeedback(null);
                      setNeedsVerification(false);
                      setRegistrationConflict(null);
                    }}
                    className="absolute inset-0 size-full cursor-pointer opacity-0"
                  />
                  <Icon name={option.icon} />
                  <strong className="mt-3 text-sm font-semibold">{option.title}</strong>
                  <small className="mt-1 text-xs text-muted">{option.subtitle}</small>
                  <span
                    className={`pointer-events-none absolute top-4 right-4 size-3.5 rounded-full border ${role === option.value ? "border-4 border-brand" : "border-slate-400"}`}
                  />
                </label>
              ))}
            </div>
          </fieldset>
        )}
        <button
          type="button"
          disabled={busy}
          onClick={() => void google()}
          className="flex min-h-12 w-full items-center justify-center gap-3 rounded border border-[#747775] bg-white p-3 font-[Arial,sans-serif] text-sm font-medium text-[#1f1f1f] transition-colors hover:border-slate-800 hover:bg-slate-50 active:bg-slate-100 disabled:opacity-60"
        >
          <img src={googleIcon} width={20} height={20} alt="" className="size-5" />
          <span>
            {confirmGoogle ? "Leave draft and continue with Google" : "Continue with Google"}
          </span>
        </button>
        <div className="my-6 flex items-center gap-4 text-xs text-muted before:h-px before:flex-1 before:bg-line after:h-px after:flex-1 after:bg-line">
          <span>or continue with email</span>
        </div>
        <div className="space-y-5">
          {register && (
            <div>
              <label className={labelClass} htmlFor="full-name">
                Full name
              </label>
              <input
                className={inputClass}
                id="full-name"
                name="fullName"
                type="text"
                required
                maxLength={150}
                autoComplete="name"
                placeholder="Your full name"
              />
            </div>
          )}
          <div>
            <label className={labelClass} htmlFor="email">
              Email address
            </label>
            <input
              className={inputClass}
              id="email"
              name="email"
              type="email"
              required
              maxLength={254}
              autoComplete="email"
              placeholder="you@example.com"
              onChange={() => {
                setFeedback(null);
                setRegistrationConflict(null);
                setNeedsVerification(false);
              }}
            />
          </div>
          {register && (
            <Suspense
              fallback={
                <div
                  aria-busy="true"
                  aria-label="Loading phone number"
                  className="h-20 rounded-lg bg-slate-50"
                />
              }
            >
              <PhoneNumberField disabled={busy} />
            </Suspense>
          )}
          <div>
            <label className={labelClass} htmlFor="password">
              Password
            </label>
            <div className="relative">
              <input
                ref={password}
                className={`${inputClass} pr-12`}
                id="password"
                name="password"
                type={visible ? "text" : "password"}
                required
                minLength={register ? 12 : undefined}
                maxLength={128}
                autoComplete={register ? "new-password" : "current-password"}
                placeholder={register ? "Create a password" : "Enter your password"}
                onChange={checkConfirmation}
              />
              <button
                type="button"
                aria-label={visible ? "Hide password" : "Show password"}
                aria-pressed={visible}
                onClick={() => setVisible(!visible)}
                className="absolute top-1 right-1 grid size-10 place-items-center text-slate-600"
              >
                <Icon name="eye" className="size-5" />
              </button>
            </div>
            {register && <p className="mt-2 text-xs">Use 12–128 characters. Spaces are welcome.</p>}
            {!register && (
              <Link
                to="/forgot-password"
                className="mt-3 inline-block text-sm font-semibold text-brand underline"
              >
                Forgot password?
              </Link>
            )}
          </div>
          {register && (
            <div>
              <label className={labelClass} htmlFor="confirm-password">
                Confirm password
              </label>
              <input
                ref={confirmation}
                className={inputClass}
                id="confirm-password"
                type={visible ? "text" : "password"}
                required
                minLength={12}
                maxLength={128}
                autoComplete="new-password"
                placeholder="Enter your password again"
                onChange={checkConfirmation}
              />
            </div>
          )}
        </div>
        <button
          type="submit"
          disabled={busy}
          className="mt-6 flex min-h-[50px] w-full items-center justify-between gap-5 rounded border border-brand bg-brand px-5 py-3.5 text-base font-semibold text-white transition-colors hover:border-brand-dark hover:bg-brand-dark disabled:opacity-60"
        >
          {busy ? "Please wait…" : register ? "Create account" : "Log in"}
          <Icon name="arrow" className="size-5" />
        </button>
        <p className="mt-6 border-t border-line pt-6 text-center text-sm">
          {register ? "Already have an account?" : "New to AV Services?"}{" "}
          <Link
            to={
              requestFlow
                ? serviceRequestAuthPath(register ? "login" : "register")
                : register
                  ? "/login"
                  : "/register"
            }
            className="ml-1 inline-flex items-center gap-2 font-semibold text-brand"
          >
            {register ? "Log in" : "Create an account"}
            <Icon name="arrow" className="size-4" />
          </Link>
        </p>
      </form>
    </>
  );
}
