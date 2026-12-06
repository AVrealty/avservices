import { useState } from "react";
import type { DirectoryPerson } from "@/types/dashboard";

export function AccountAccessControls({
  person,
  currentUserId,
}: {
  person: DirectoryPerson;
  currentUserId: string;
}) {
  const [confirming, setConfirming] = useState(false);
  const suspended = person.status === "suspended";
  const self = person.id === currentUserId;
  return (
    <section className="mt-6 border-t border-line pt-6">
      <h3 className="text-base">Account access</h3>
      <p className="mt-2 text-sm">
        {self
          ? "You cannot revoke access to your own account from this screen."
          : suspended
            ? "Sign-in access is suspended for this account."
            : "Revoking access suspends sign-in. It does not delete the account or its service history."}
      </p>
      <button
        type="button"
        disabled={self}
        onClick={() => setConfirming(!confirming)}
        aria-expanded={confirming}
        className={`mt-4 rounded-lg border px-4 py-2.5 text-sm font-medium disabled:opacity-50 ${suspended ? "border-line text-navy" : "border-red-200 text-red-800 hover:bg-red-50"}`}
      >
        {suspended ? "Restore account access" : "Revoke account access"}
      </button>
      {confirming && (
        <div className="mt-4 rounded-lg border border-orange-200 bg-orange-50 p-4">
          <h4 className="text-sm font-semibold">
            {suspended ? "Restore" : "Revoke"} access for {person.fullName}?
          </h4>
          <p className="mt-2 text-xs">
            Account access changes are not available yet. No changes will be saved.
          </p>
          <div className="mt-4 flex flex-wrap gap-3">
            <button
              type="button"
              disabled
              className="rounded border border-line bg-white px-3 py-2 text-sm disabled:cursor-not-allowed disabled:opacity-50"
            >
              {suspended ? "Confirm restoration" : "Confirm revocation"}
            </button>
            <button
              type="button"
              onClick={() => setConfirming(false)}
              className="px-3 py-2 text-sm underline"
            >
              Cancel
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
