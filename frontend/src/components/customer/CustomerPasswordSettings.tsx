import { useContext, useState } from "react";
import { DashboardSessionContext } from "@/components/dashboard/dashboardSessionContext";
import { useCustomerResource } from "./useCustomerResource";
import { api, errorMessage } from "@/services/auth";

export function CustomerPasswordSettings() {
  const context = useContext(DashboardSessionContext);
  const resource = useCustomerResource<{ hasPassword: boolean }>("/profile/security");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ error: boolean; text: string } | null>(null);
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!context || busy) return;
    const form = event.currentTarget,
      fields = new FormData(form);
    if (fields.get("newPassword") !== fields.get("confirmation")) {
      setNotice({ error: true, text: "New passwords must match." });
      return;
    }
    setBusy(true);
    setNotice(null);
    try {
      const result = await api<{ message: string }>("/profile/password", {
        csrfToken: context.session.csrfToken,
        body: {
          currentPassword: fields.get("currentPassword"),
          newPassword: fields.get("newPassword"),
        },
      });
      form.reset();
      setNotice({ error: false, text: result.message });
    } catch (error) {
      setNotice({ error: true, text: errorMessage(error) });
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="border-t border-line p-5 sm:p-7">
      {resource.error ? (
        <div role="alert">
          <p>{resource.error}</p>
          <button onClick={resource.reload} className="mt-3 text-sm font-semibold text-brand">
            Retry security settings
          </button>
        </div>
      ) : !resource.data ? (
        <p role="status" className="text-sm">
          Loading security settings…
        </p>
      ) : !resource.data.hasPassword ? (
        <p className="text-sm text-muted">
          You sign in with Google. Manage your password in your Google account.
        </p>
      ) : (
        <>
          <p className="text-sm text-muted">
            Choose a new password here. Your current session stays signed in; other sessions will be
            signed out.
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
            {[
              { name: "currentPassword", label: "Current password", min: 1 },
              { name: "newPassword", label: "New password", min: 12 },
              { name: "confirmation", label: "Confirm new password", min: 12 },
            ].map((field) => (
              <label className="block text-sm font-medium" key={field.name}>
                {field.label}
                <input
                  type="password"
                  name={field.name}
                  required
                  minLength={field.min}
                  maxLength={128}
                  autoComplete={
                    field.name === "currentPassword" ? "current-password" : "new-password"
                  }
                  disabled={busy}
                  className="mt-2 h-12 w-full rounded-lg border border-line px-3"
                />
              </label>
            ))}
            <p className="text-xs text-muted">Use 12–128 characters for your new password.</p>
            <button
              disabled={busy || !context}
              className="rounded-lg bg-brand px-5 py-3 text-sm font-semibold text-white disabled:opacity-50"
            >
              {busy ? "Updating…" : "Update password"}
            </button>
          </form>
        </>
      )}
    </div>
  );
}
