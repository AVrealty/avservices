import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Container } from "@/components/common/Container";
import { AuthNotice, type AuthNoticeTone } from "@/components/auth/AuthNotice";
import {
  api,
  ApiError,
  authErrorTone,
  errorMessage,
  sessionDestination,
  type Session,
} from "@/services/auth";

export default function ChangePasswordPage() {
  const navigate = useNavigate();
  const [session, setSession] = useState<Session | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [feedback, setFeedback] = useState<{ tone: AuthNoticeTone; message: string } | null>(null);
  const current = useRef<HTMLInputElement>(null),
    password = useRef<HTMLInputElement>(null),
    confirmation = useRef<HTMLInputElement>(null);
  useEffect(() => {
    let active = true;
    api<Session>("/auth/me")
      .then((result) => {
        if (!active) return;
        if (!result.passwordChangeRequired) navigate(sessionDestination(result), { replace: true });
        else setSession(result);
      })
      .catch((error) => {
        if (!active) return;
        if (error instanceof ApiError && error.status === 401)
          navigate("/login", { replace: true });
        else setFeedback({ tone: authErrorTone(error), message: errorMessage(error) });
      });
    return () => {
      active = false;
    };
  }, [navigate]);
  function confirmPassword() {
    confirmation.current?.setCustomValidity(
      confirmation.current.value !== password.current?.value ? "Passwords must match." : "",
    );
  }
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!session || busy) return;
    const fields = new FormData(event.currentTarget);
    setBusy(true);
    setFeedback(null);
    try {
      const result = await api<{ message: string }>("/auth/change-password", {
        body: {
          currentPassword: fields.get("currentPassword"),
          newPassword: fields.get("newPassword"),
        },
        csrfToken: session.csrfToken,
      });
      for (const input of [current, password, confirmation])
        if (input.current) input.current.value = "";
      setDone(true);
      setSession(null);
      setFeedback({ tone: "success", message: result.message });
    } catch (error) {
      setFeedback({ tone: authErrorTone(error), message: errorMessage(error) });
    } finally {
      setBusy(false);
    }
  }
  async function logout() {
    if (!session || busy) return;
    setBusy(true);
    try {
      await api<void>("/auth/logout", { body: {}, csrfToken: session.csrfToken });
      navigate("/login", { replace: true });
    } catch (error) {
      setFeedback({ tone: authErrorTone(error), message: errorMessage(error) });
    } finally {
      setBusy(false);
    }
  }
  return (
    <Container className="py-14">
      <section className="mx-auto max-w-lg rounded-xl border border-line bg-white p-6 sm:p-10">
        <h1 className="text-3xl">{done ? "Password changed" : "Change your temporary password"}</h1>
        {!done && (
          <p className="mt-4">Choose a new password before accessing your staff dashboard.</p>
        )}
        {feedback && (
          <AuthNotice tone={feedback.tone} message={feedback.message} autoFocus className="mt-5" />
        )}
        {!session && !feedback && !done && (
          <p role="status" className="mt-5">
            Checking your session…
          </p>
        )}
        {session && !done && (
          <form className="mt-6 space-y-5" onSubmit={submit} aria-busy={busy}>
            {[
              {
                name: "currentPassword",
                label: "Current temporary password",
                ref: current,
                min: 1,
                complete: "current-password",
              },
              {
                name: "newPassword",
                label: "New password",
                ref: password,
                min: 12,
                complete: "new-password",
              },
              {
                name: "confirmation",
                label: "Confirm new password",
                ref: confirmation,
                min: 12,
                complete: "new-password",
              },
            ].map((field) => (
              <label key={field.name} className="block text-sm font-medium">
                {field.label}
                <input
                  ref={field.ref}
                  name={field.name}
                  type="password"
                  autoComplete={field.complete}
                  minLength={field.min}
                  maxLength={128}
                  required
                  disabled={busy}
                  onChange={confirmPassword}
                  className="mt-2 h-12 w-full rounded-lg border border-line px-3 disabled:opacity-60"
                />
              </label>
            ))}
            <p className="text-xs">
              Use 12–128 characters. Choose a different password from the temporary one.
            </p>
            <button
              disabled={busy}
              className="w-full rounded-lg bg-brand px-5 py-3 font-semibold text-white disabled:opacity-50"
            >
              {busy ? "Please wait…" : "Change password"}
            </button>
            <button
              type="button"
              onClick={() => void logout()}
              disabled={busy}
              className="text-sm font-medium text-brand underline"
            >
              Log out
            </button>
          </form>
        )}
        {done ? (
          <Link to="/login" className="mt-6 inline-block font-semibold text-brand underline">
            Continue to login
          </Link>
        ) : (
          <Link
            to="/forgot-password"
            className="mt-6 inline-block text-sm font-medium text-brand underline"
          >
            Request a password reset code
          </Link>
        )}
      </section>
    </Container>
  );
}
