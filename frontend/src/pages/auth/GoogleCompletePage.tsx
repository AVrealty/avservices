import { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { Container } from "@/components/common/Container";
import { api, sessionDestination, errorMessage, type Session } from "@/services/auth";
import { AuthNotice } from "@/components/auth/AuthNotice";

type Outcome = {
  title: string;
  message: string;
  action: string;
  destination: "/login" | "/register";
};

const outcomes: Record<string, Outcome> = {
  google_registration_required: {
    title: "No account found",
    message:
      "This Google email is not registered with AV Services yet. Create an account and choose Customer or Technician to get started.",
    action: "Create an account",
    destination: "/register",
  },
  google_password_login_required: {
    title: "Log in with your password",
    message:
      "This email is already registered with a password. Use your email and password to log in.",
    action: "Log in with password",
    destination: "/login",
  },
  google_account_conflict: {
    title: "Account already exists",
    message:
      "This email already has an account. Use the original sign-in method, or contact the team if you need help.",
    action: "Back to login",
    destination: "/login",
  },
  google_email_mismatch: {
    title: "Account email could not be confirmed",
    message: "Google could not confirm the email on this account. Please contact the team.",
    action: "Back to login",
    destination: "/login",
  },
  account_unavailable: {
    title: "Account unavailable",
    message: "This account cannot sign in. Please contact the team for assistance.",
    action: "Back to login",
    destination: "/login",
  },
  invalid_oauth_state: {
    title: "Google sign-in session expired",
    message:
      "Your Google sign-in session expired or could not be confirmed. Return to login and select Continue with Google again.",
    action: "Try Google sign-in again",
    destination: "/login",
  },
  invalid_oauth_callback: {
    title: "Google sign-in was interrupted",
    message: "Google did not return a complete sign-in response. Please start sign-in again.",
    action: "Try Google sign-in again",
    destination: "/login",
  },
  google_provider_error: {
    title: "Google could not confirm sign-in",
    message:
      "We could not verify the response from Google. Please try again. If this continues, contact the team.",
    action: "Try Google sign-in again",
    destination: "/login",
  },
  rate_limited: {
    title: "Too many sign-in attempts",
    message: "Please wait a few minutes before trying Google sign-in again.",
    action: "Back to login",
    destination: "/login",
  },
  cancelled: {
    title: "Google sign-in cancelled",
    message: "You cancelled Google sign-in. You can try again or log in with your password.",
    action: "Back to login",
    destination: "/login",
  },
  failed: {
    title: "Google sign-in could not be completed",
    message: "Something went wrong while signing in. Please try again or contact the team.",
    action: "Back to login",
    destination: "/login",
  },
};
export default function GoogleCompletePage() {
  const [params] = useSearchParams(),
    navigate = useNavigate(),
    outcome = params.get("outcome") ?? "failed";
  const [error, setError] = useState("");
  const content = outcomes[outcome] ?? outcomes.failed;
  const warning = [
    "google_registration_required",
    "google_password_login_required",
    "google_account_conflict",
    "invalid_oauth_state",
    "cancelled",
    "rate_limited",
  ].includes(outcome);
  useEffect(() => {
    if (outcome !== "success") return;
    let active = true;
    api<Session>("/auth/me")
      .then((session) => {
        if (active) navigate(sessionDestination(session), { replace: true });
      })
      .catch((error) => {
        if (active) setError(errorMessage(error));
      });
    return () => {
      active = false;
    };
  }, [outcome, navigate]);
  return (
    <Container className="py-14">
      <section className="mx-auto max-w-lg rounded border border-line p-8">
        <h1 className="text-3xl">{outcome === "success" ? "Google sign-in" : content.title}</h1>
        {error ? (
          <AuthNotice tone="error" message={error} className="mt-5" />
        ) : outcome === "success" ? (
          <p className="mt-5" role="status">
            Restoring your session…
          </p>
        ) : (
          <AuthNotice
            tone={warning ? "warning" : "error"}
            message={content.message}
            className="mt-5"
          />
        )}
        <div className="mt-6 flex flex-wrap gap-5">
          <Link
            className="rounded bg-brand px-5 py-3 font-semibold text-white"
            to={content.destination}
          >
            {content.action}
          </Link>
          <Link className="self-center text-brand underline" to="/">
            Back to home
          </Link>
        </div>
      </section>
    </Container>
  );
}
