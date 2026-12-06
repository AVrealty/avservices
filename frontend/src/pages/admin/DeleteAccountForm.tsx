import { useContext, useState } from "react";
import { DashboardSessionContext } from "@/components/dashboard/dashboardSessionContext";
import { AuthNotice } from "@/components/auth/AuthNotice";
import { api, errorMessage } from "@/services/auth";
import type { AdminAccount } from "@/services/accounts";

export function DeleteAccountForm({
  account,
  onDeleted,
  onBusyChange,
}: {
  account: AdminAccount;
  onDeleted: (message: string) => void;
  onBusyChange: (busy: boolean) => void;
}) {
  const context = useContext(DashboardSessionContext);
  const [confirming, setConfirming] = useState(false);
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  if (!context) return null;
  if (context.session.user.id === account.id)
    return (
      <p className="mt-6 border-t border-line pt-5 text-sm text-muted">
        You cannot delete your own admin account.
      </p>
    );

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!context || busy || email.trim().toLowerCase() !== account.email) return;
    setBusy(true);
    onBusyChange(true);
    setError("");
    try {
      const result = await api<{ message: string }>(`/admin/accounts/${account.id}/delete`, {
        body: { confirmationEmail: email.trim().toLowerCase() },
        csrfToken: context.session.csrfToken,
      });
      onDeleted(result.message);
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setBusy(false);
      onBusyChange(false);
    }
  }
  return (
    <section className="mt-6 border-t border-line pt-5" aria-label="Delete account">
      {!confirming ? (
        <button
          type="button"
          onClick={() => setConfirming(true)}
          className="rounded-lg border border-red-300 px-4 py-2.5 text-sm font-semibold text-red-700 hover:bg-red-50"
        >
          Delete account
        </button>
      ) : (
        <form onSubmit={submit} aria-busy={busy} className="space-y-4">
          <h3 className="text-lg">Permanently delete this account?</h3>
          <AuthNotice
            inline
            tone="warning"
            message={`This removes ${account.fullName}'s account, sign-in methods, sessions, and technician profile. Profile pictures will be removed from storage. This cannot be undone.`}
          />
          {error && <AuthNotice tone="error" message={error} autoFocus />}
          <label className="block text-sm font-medium">
            Type {account.email} to confirm
            <input
              name="confirmationEmail"
              type="email"
              autoComplete="off"
              required
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              disabled={busy}
              className="mt-2 h-12 w-full rounded-lg border border-line px-3"
            />
          </label>
          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                setConfirming(false);
                setEmail("");
                setError("");
              }}
              className="rounded-lg border border-line px-4 py-2.5 text-sm font-semibold disabled:opacity-50"
            >
              Cancel deletion
            </button>
            <button
              type="submit"
              disabled={busy || email.trim().toLowerCase() !== account.email}
              className="rounded-lg bg-red-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-red-800 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {busy ? "Deleting account…" : "Permanently delete account"}
            </button>
          </div>
        </form>
      )}
    </section>
  );
}
