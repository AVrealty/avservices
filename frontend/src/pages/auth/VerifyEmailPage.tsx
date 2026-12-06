import { useEffect, useRef, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { Container } from "@/components/common/Container";
import { api, authErrorTone, errorMessage } from "@/services/auth";
import { AuthNotice, type AuthNoticeTone } from "@/components/auth/AuthNotice";

export default function VerifyEmailPage() {
  const location = useLocation();
  const [email, setEmail] = useState(() =>
    typeof location.state?.email === "string" ? location.state.email.slice(0, 254) : "",
  );
  const [code, setCode] = useState("");
  const [cooldown, setCooldown] = useState(0);
  const emailInput = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false),
    [verified, setVerified] = useState(false),
    [feedback, setFeedback] = useState<{ tone: AuthNoticeTone; message: string } | null>(null);
  useEffect(() => {
    if (!cooldown) return;
    const timer = window.setTimeout(() => setCooldown((value) => Math.max(0, value - 1)), 1000);
    return () => window.clearTimeout(timer);
  }, [cooldown]);
  async function verify(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setFeedback(null);
    try {
      await api<{ message: string }>("/auth/verify-email", {
        body: { email: email.trim().toLowerCase(), code: code.trim().toUpperCase() },
      });
      setFeedback({
        tone: "success",
        message: "Your email address has been verified. You can now log in to your account.",
      });
      setVerified(true);
      setCode("");
    } catch (error) {
      setFeedback({ tone: authErrorTone(error), message: errorMessage(error) });
    } finally {
      setBusy(false);
    }
  }
  async function resend() {
    if (busy || cooldown || !emailInput.current?.reportValidity()) return;
    setBusy(true);
    setFeedback(null);
    try {
      const result = await api<{ message: string }>("/auth/resend-verification", {
        body: { email: email.trim().toLowerCase() },
      });
      setFeedback({ tone: "success", message: result.message });
      setCode("");
      setCooldown(60);
    } catch (error) {
      setFeedback({ tone: authErrorTone(error), message: errorMessage(error) });
    } finally {
      setBusy(false);
    }
  }
  return (
    <Container className="py-14">
      <section className="mx-auto max-w-lg rounded border border-line bg-white p-6 sm:p-10">
        <h1 className="text-3xl">{verified ? "Email verified" : "Verify your email"}</h1>
        {!verified && (
          <p className="mt-4">
            Enter the 8-character code sent to your email. Codes contain letters and numbers and
            expire after 10 minutes.
          </p>
        )}
        {feedback && (
          <AuthNotice tone={feedback.tone} message={feedback.message} autoFocus className="mt-6" />
        )}
        {!verified && (
          <form onSubmit={verify} className="mt-6 space-y-5" aria-busy={busy}>
            <div>
              <label htmlFor="verification-email" className="block text-sm font-medium">
                Email address
              </label>
              <input
                ref={emailInput}
                id="verification-email"
                name="email"
                type="email"
                autoComplete="email"
                required
                maxLength={254}
                value={email}
                disabled={busy}
                onChange={(event) => {
                  setEmail(event.target.value);
                  setCode("");
                  setFeedback(null);
                }}
                className="mt-2 h-12 w-full rounded border border-slate-300 px-3 disabled:opacity-60"
              />
            </div>
            <div>
              <label htmlFor="verification-code" className="block text-sm font-medium">
                Verification code
              </label>
              <input
                id="verification-code"
                name="code"
                type="text"
                inputMode="text"
                autoComplete="one-time-code"
                autoCapitalize="characters"
                spellCheck={false}
                required
                minLength={8}
                maxLength={8}
                pattern="[A-Za-z0-9]{8}"
                value={code}
                disabled={busy}
                onChange={(event) => setCode(event.target.value.trim().toUpperCase())}
                placeholder="AB2CD3EF"
                aria-describedby="code-help"
                className="mt-2 h-14 w-full rounded border border-slate-300 px-3 font-mono text-2xl tracking-[.2em] uppercase disabled:opacity-60"
              />
              <p id="code-help" className="mt-2 text-xs text-muted">
                Paste or type the code. Uppercase and lowercase are accepted.
              </p>
            </div>
            <button
              disabled={busy}
              className="w-full rounded bg-brand px-5 py-3 font-semibold text-white disabled:opacity-60"
            >
              {busy ? "Please wait…" : "Verify email"}
            </button>
            <div className="border-t border-line pt-5">
              <button
                type="button"
                onClick={resend}
                disabled={busy || cooldown > 0}
                className="rounded border border-line px-5 py-3 font-semibold disabled:opacity-60"
              >
                {cooldown ? `Resend code in ${cooldown}s` : "Send a new code"}
              </button>
            </div>
          </form>
        )}
        <Link to="/login" className="mt-6 inline-block font-semibold text-brand underline">
          Continue to login
        </Link>
      </section>
    </Container>
  );
}
