import { useContext, useState } from "react";
import { DashboardSessionContext } from "@/components/dashboard/dashboardSessionContext";
import { api, errorMessage, type AuthUser } from "@/services/auth";

export function CustomerEmailSettings() {
  const context = useContext(DashboardSessionContext);
  const [pending, setPending] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ error: boolean; text: string } | null>(null);
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!context || busy) return;
    const form = event.currentTarget,
      fields = new FormData(form);
    setBusy(true);
    setNotice(null);
    try {
      const email = pending ?? String(fields.get("email")).trim().toLowerCase();
      const result = await api<{ message: string; user?: AuthUser }>(
        `/profile/email/${pending ? "confirm" : "request"}`,
        {
          csrfToken: context.session.csrfToken,
          body: pending
            ? { email, currentCode: fields.get("currentCode"), newCode: fields.get("newCode") }
            : { email },
        },
      );
      if (result.user) {
        context.updateProfile(result.user);
        setPending(null);
        form.reset();
      } else {
        setPending(email);
        form.reset();
      }
      setNotice({ error: false, text: result.message });
    } catch (error) {
      setNotice({ error: true, text: errorMessage(error) });
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="border-t border-line p-5 sm:p-7">
      <p className="text-sm text-muted">
        Current email:{" "}
        <span className="break-all font-medium text-navy">{context?.session.user.email}</span>
      </p>
      <p className="mt-2 max-w-2xl text-sm text-muted">
        Verify your current and new addresses to change your account email. Google sign-in stays
        linked to your original Google account.
      </p>
      {notice && (
        <p
          role={notice.error ? "alert" : "status"}
          className={`mt-4 rounded-lg p-3 text-sm ${notice.error ? "bg-red-50 text-red-800" : "bg-green-50 text-green-800"}`}
        >
          {notice.text}
        </p>
      )}
      <form onSubmit={submit} aria-busy={busy} className="mt-5 max-w-xl space-y-4">
        {pending ? (
          <>
            <p className="text-sm">
              Changing to <strong className="break-all">{pending}</strong>
            </p>
            {[
              { name: "currentCode", label: "Code sent to current email" },
              { name: "newCode", label: "Code sent to new email" },
            ].map((field) => (
              <label key={field.name} className="block text-sm font-medium">
                {field.label}
                <input
                  name={field.name}
                  required
                  minLength={8}
                  maxLength={8}
                  pattern="[A-Za-z0-9]{8}"
                  autoComplete="one-time-code"
                  disabled={busy}
                  className="mt-2 h-12 w-full rounded-lg border border-line px-3 font-mono uppercase tracking-widest"
                />
              </label>
            ))}
          </>
        ) : (
          <label className="block text-sm font-medium">
            New email address
            <input
              type="email"
              name="email"
              required
              maxLength={254}
              autoComplete="email"
              disabled={busy}
              className="mt-2 h-12 w-full rounded-lg border border-line px-3"
            />
          </label>
        )}
        <div className="flex flex-wrap items-center gap-4">
          <button
            disabled={busy || !context}
            className="rounded-lg bg-brand px-5 py-3 text-sm font-semibold text-white disabled:opacity-50"
          >
            {busy
              ? "Please wait…"
              : pending
                ? "Verify and change email"
                : "Send verification codes"}
          </button>
          {pending && (
            <button
              type="button"
              disabled={busy}
              className="text-sm font-semibold text-brand"
              onClick={() => {
                setPending(null);
                setNotice(null);
              }}
            >
              Change address or request new codes
            </button>
          )}
        </div>
        {pending && (
          <p className="text-xs text-muted">
            Codes expire in 10 minutes. Requesting new codes replaces the previous pair; wait one
            minute between requests.
          </p>
        )}
      </form>
    </div>
  );
}
