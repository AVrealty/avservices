import { useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { Container } from "@/components/common/Container";
import { AuthNotice, type AuthNoticeTone } from "@/components/auth/AuthNotice";
import { api, authErrorTone, errorMessage } from "@/services/auth";

const inputClass = "mt-2 h-12 w-full rounded border border-slate-300 px-3 disabled:opacity-60";

export default function PasswordRecoveryPage({ mode }: { mode: "forgot" | "reset" }) {
  const reset = mode === "reset";
  const location = useLocation();
  const navigate = useNavigate();
  const [email, setEmail] = useState(() =>
    typeof location.state?.email === "string" ? location.state.email.slice(0, 254) : "",
  );
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [feedback, setFeedback] = useState<{ tone: AuthNoticeTone; message: string } | null>(() =>
    typeof location.state?.message === "string"
      ? { tone: "success", message: location.state.message }
      : null,
  );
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
    setBusy(true);
    setFeedback(null);
    try {
      const address = email.trim().toLowerCase();
      const result = await api<{ message: string }>(
        reset ? "/auth/reset-password" : "/auth/forgot-password",
        {
          body: reset
            ? {
                email: address,
                code: String(fields.get("code") ?? "")
                  .trim()
                  .toUpperCase(),
                password: fields.get("password"),
              }
            : { email: address },
        },
      );
      if (reset) {
        if (password.current) password.current.value = "";
        if (confirmation.current) confirmation.current.value = "";
        setDone(true);
        setFeedback({ tone: "success", message: result.message });
      } else {
        navigate("/reset-password", {
          replace: true,
          state: { email: address, message: result.message },
        });
      }
    } catch (error) {
      setFeedback({ tone: authErrorTone(error), message: errorMessage(error) });
    } finally {
      setBusy(false);
    }
  }
  return (
    <Container className="py-14">
      <section className="mx-auto max-w-lg rounded border border-line bg-white p-6 sm:p-10">
        <h1 className="text-3xl">
          {done ? "Password reset" : reset ? "Choose a new password" : "Forgot your password?"}
        </h1>
        {!done && (
          <p className="mt-4">
            {reset
              ? "Enter the 8-character code from your email and your new password. Codes expire after 10 minutes."
              : "Enter your account email to request a password reset code. If you registered with Google, use Continue with Google on the login page."}
          </p>
        )}
        {feedback && (
          <AuthNotice tone={feedback.tone} message={feedback.message} autoFocus className="mt-6" />
        )}
        {!done && (
          <form onSubmit={submit} className="mt-6 space-y-5" aria-busy={busy}>
            <div>
              <label htmlFor="recovery-email" className="block text-sm font-medium">
                Email address
              </label>
              <input
                id="recovery-email"
                name="email"
                type="email"
                autoComplete="email"
                required
                maxLength={254}
                value={email}
                disabled={busy}
                onChange={(event) => {
                  setEmail(event.target.value);
                  setFeedback(null);
                }}
                className={inputClass}
              />
            </div>
            {reset && (
              <>
                <div>
                  <label htmlFor="reset-code" className="block text-sm font-medium">
                    Reset code
                  </label>
                  <input
                    id="reset-code"
                    name="code"
                    type="text"
                    autoComplete="one-time-code"
                    autoCapitalize="characters"
                    spellCheck={false}
                    required
                    minLength={8}
                    maxLength={8}
                    pattern="[A-Za-z0-9]{8}"
                    disabled={busy}
                    className={`${inputClass} font-mono tracking-widest uppercase`}
                  />
                </div>
                <div>
                  <label htmlFor="new-password" className="block text-sm font-medium">
                    New password
                  </label>
                  <input
                    ref={password}
                    id="new-password"
                    name="password"
                    type="password"
                    autoComplete="new-password"
                    required
                    minLength={12}
                    maxLength={128}
                    disabled={busy}
                    onChange={checkConfirmation}
                    className={inputClass}
                  />
                  <p className="mt-2 text-xs">Use 12–128 characters. Spaces are welcome.</p>
                </div>
                <div>
                  <label htmlFor="confirm-new-password" className="block text-sm font-medium">
                    Confirm new password
                  </label>
                  <input
                    ref={confirmation}
                    id="confirm-new-password"
                    type="password"
                    autoComplete="new-password"
                    required
                    minLength={12}
                    maxLength={128}
                    disabled={busy}
                    onChange={checkConfirmation}
                    className={inputClass}
                  />
                </div>
              </>
            )}
            <button
              disabled={busy}
              className="w-full rounded bg-brand px-5 py-3 font-semibold text-white disabled:opacity-60"
            >
              {busy ? "Please wait…" : reset ? "Reset password" : "Send reset code"}
            </button>
          </form>
        )}
        <div className="mt-6 flex flex-wrap gap-5">
          <Link to="/login" className="font-semibold text-brand underline">
            {done ? "Continue to login" : "Back to login"}
          </Link>
          {reset && !done && (
            <Link
              to="/forgot-password"
              state={{ email }}
              className="font-semibold text-brand underline"
            >
              Request a new code
            </Link>
          )}
        </div>
      </section>
    </Container>
  );
}
