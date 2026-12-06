import { useEffect, useRef, useState } from "react";
import { Icon } from "@/components/common/Icon";
import { UserAvatar } from "@/components/dashboard/UserAvatar";
import { StatusBadge } from "@/components/dashboard/StatusBadge";
import { AuthNotice } from "@/components/auth/AuthNotice";
import { roleLabels } from "@/config/dashboard";
import { api, errorMessage } from "@/services/auth";
import type { AdminAccount } from "@/services/accounts";
import { DeleteAccountForm } from "./DeleteAccountForm";
import { AccountStatusForm } from "./AccountStatusForm";

export function AccountDetailsDialog({
  id,
  onClose,
  onChanged,
}: {
  id: string;
  onClose: () => void;
  onChanged: (message: string) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [result, setResult] = useState<{ account?: AdminAccount; error?: string } | null>(null);
  const [retry, setRetry] = useState(0);
  const [mutating, setMutating] = useState(false);
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  useEffect(() => {
    let active = true;
    api<{ account: AdminAccount }>(`/admin/accounts/${id}`)
      .then(({ account }) => {
        if (active) setResult({ account });
      })
      .catch((error) => {
        if (active) setResult({ error: errorMessage(error) });
      });
    return () => {
      active = false;
    };
  }, [id, retry]);
  const account = result?.account;
  const date = (value: string | null) =>
    value
      ? new Intl.DateTimeFormat("en-US", {
          timeZone: "America/Chicago",
          dateStyle: "medium",
          timeStyle: "short",
        }).format(new Date(value)) + " CT"
      : "Not recorded";
  return (
    <dialog
      ref={dialog}
      onClose={onClose}
      onCancel={(event) => {
        if (mutating) event.preventDefault();
      }}
      aria-labelledby="account-details-title"
      className="fixed inset-0 m-auto max-h-[90dvh] w-[calc(100%_-_2rem)] max-w-xl overflow-y-auto rounded-2xl border border-line bg-white p-6 shadow-xl backdrop:bg-navy/50 sm:p-8"
    >
      <div className="flex items-start justify-between gap-4">
        <h2 id="account-details-title" className="text-2xl">
          {account?.fullName ?? "Account details"}
        </h2>
        <button
          type="button"
          aria-label="Close account details"
          disabled={mutating}
          onClick={() => dialog.current?.close()}
          className="grid size-9 shrink-0 place-items-center rounded border border-line"
        >
          <Icon name="close" className="size-4" />
        </button>
      </div>
      {!result && (
        <p role="status" className="mt-5">
          Loading account details…
        </p>
      )}
      {result?.error && (
        <AuthNotice tone="error" message={result.error} className="mt-5">
          <button
            type="button"
            onClick={() => {
              setResult(null);
              setRetry((value) => value + 1);
            }}
            className="font-medium underline"
          >
            Retry account details
          </button>
        </AuthNotice>
      )}
      {account && (
        <>
          <div className="mt-5 flex items-center gap-4">
            <UserAvatar name={account.fullName} url={account.avatarUrl} />
            <div>
              <p className="text-sm">{roleLabels[account.role]}</p>
              <StatusBadge status={account.accountStatus} />
            </div>
          </div>
          <dl className="mt-6 grid gap-5 sm:grid-cols-2">
            {[
              ["Email", account.email],
              ["Phone", account.phone ?? "Not provided"],
              ["Joined", date(account.createdAt)],
              ["Last login", date(account.lastLoginAt)],
              ...(account.role !== "staff"
                ? [["Email verification", account.emailVerifiedAt ? "Verified" : "Unverified"]]
                : []),
              ...(account.role === "technician"
                ? [["Professional verification", account.technicianStatus ?? "Unavailable"]]
                : []),
              ...(account.role === "staff"
                ? [["Password setup", account.mustChangePassword ? "Required" : "Complete"]]
                : []),
            ].map(([label, value]) => (
              <div key={label}>
                <dt className="text-xs text-muted">{label}</dt>
                <dd className="mt-1 break-words text-sm font-medium">{value}</dd>
              </div>
            ))}
          </dl>
          <fieldset disabled={mutating}>
            <AccountStatusForm account={account} onChanged={onChanged} onBusyChange={setMutating} />
            <DeleteAccountForm account={account} onDeleted={onChanged} onBusyChange={setMutating} />
          </fieldset>
        </>
      )}
    </dialog>
  );
}
