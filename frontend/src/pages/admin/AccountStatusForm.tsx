import { useContext, useState } from "react";
import { DashboardSessionContext } from "@/components/dashboard/dashboardSessionContext";
import { AuthNotice } from "@/components/auth/AuthNotice";
import { api, errorMessage } from "@/services/auth";
import type { AdminAccount } from "@/services/accounts";

export function AccountStatusForm({
  account,
  onChanged,
  onBusyChange,
}: {
  account: AdminAccount;
  onChanged: (message: string) => void;
  onBusyChange: (busy: boolean) => void;
}) {
  const context = useContext(DashboardSessionContext);
  const [status, setStatus] = useState(account.accountStatus);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  if (!context || context.session.user.id === account.id) return null;
  const label =
    status === "active"
      ? "Restore account"
      : status === "suspended"
        ? "Suspend account"
        : "Deactivate account";
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!context || busy || !confirming || status === account.accountStatus) return;
    setBusy(true);
    onBusyChange(true);
    setError("");
    try {
      const result = await api<{ message: string }>(`/admin/accounts/${account.id}/status`, {
        body: { status, confirmationEmail: account.email },
        csrfToken: context.session.csrfToken,
      });
      onChanged(result.message);
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setBusy(false);
      onBusyChange(false);
    }
  }
  return (
    <form onSubmit={submit} className="mt-6 space-y-4 border-t border-line pt-5" aria-busy={busy}>
      <h3 className="text-lg">Account access</h3>
      <label className="block text-sm font-medium">
        Account status
        <select
          value={status}
          disabled={busy || confirming}
          onChange={(event) => {
            setStatus(event.target.value as AdminAccount["accountStatus"]);
            setError("");
          }}
          className="mt-2 h-12 w-full rounded-lg border border-line bg-white px-3"
        >
          <option value="active">Active</option>
          <option value="suspended">Suspended</option>
          <option value="deactivated">Deactivated</option>
        </select>
      </label>
      {error && <AuthNotice tone="error" message={error} autoFocus />}
      {confirming ? (
        <>
          <AuthNotice
            inline
            tone="warning"
            message={
              status === "active"
                ? "Restore sign-in access? The user must log in again. Previous sessions remain revoked."
                : `${label} for ${account.fullName}? This keeps the account and profile records, revokes current sessions and recovery codes, and blocks sign-in until an admin restores access.`
            }
          />
          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                setConfirming(false);
                setError("");
              }}
              className="rounded-lg border border-line px-4 py-2.5 text-sm font-semibold disabled:opacity-50"
            >
              Cancel status change
            </button>
            <button
              type="submit"
              disabled={busy}
              className="rounded-lg bg-brand px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50"
            >
              {busy ? "Updating account…" : `Confirm ${label.toLowerCase()}`}
            </button>
          </div>
        </>
      ) : (
        <button
          type="button"
          disabled={status === account.accountStatus}
          onClick={() => setConfirming(true)}
          className="rounded-lg border border-line px-4 py-2.5 text-sm font-semibold disabled:opacity-50"
        >
          Review status change
        </button>
      )}
    </form>
  );
}
