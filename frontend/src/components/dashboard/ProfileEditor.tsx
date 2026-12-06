import { useContext, useState } from "react";
import { DashboardSessionContext } from "./dashboardSessionContext";
import { AuthNotice, type AuthNoticeTone } from "@/components/auth/AuthNotice";
import { api, authErrorTone, errorMessage, type AuthUser } from "@/services/auth";
import { PhoneNumberField } from "@/components/common/PhoneNumberField";

export function ProfileEditor({ user, compact = false }: { user: AuthUser; compact?: boolean }) {
  const context = useContext(DashboardSessionContext);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ tone: AuthNoticeTone; message: string } | null>(null);
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!context || busy) return;
    const form = event.currentTarget;
    const fields = new FormData(form);
    setBusy(true);
    setFeedback(null);
    try {
      const result = await api<{ user: AuthUser; message: string }>("/profile", {
        body: {
          fullName: String(fields.get("fullName") ?? "").trim(),
          phone: String(fields.get("phone") ?? "").trim() || null,
          ...(["customer", "technician"].includes(user.role)
            ? { secondaryPhone: String(fields.get("secondaryPhone") ?? "").trim() || null }
            : {}),
        },
        csrfToken: context.session.csrfToken,
      });
      context.updateProfile(result.user);
      form.reset();
      setFeedback({ tone: "success", message: result.message });
    } catch (error) {
      setFeedback({ tone: authErrorTone(error), message: errorMessage(error) });
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className={compact ? "mt-6 border-t border-line pt-6" : "border-t border-line py-6"}>
      <h3 className="text-base font-semibold">
        {compact ? "Contact details" : "Personal information"}
      </h3>
      {feedback && (
        <AuthNotice tone={feedback.tone} message={feedback.message} className="mt-5" autoFocus />
      )}
      <form onSubmit={submit} aria-busy={busy} className="mt-5 space-y-5">
        <div
          key={`${user.id}:${user.fullName}:${user.phone}:${user.secondaryPhone}`}
          className="grid gap-5 sm:grid-cols-2"
        >
          <label className="block text-sm font-medium">
            Full name
            <input
              name="fullName"
              defaultValue={user.fullName}
              required
              maxLength={150}
              autoComplete="name"
              disabled={busy}
              className="mt-2 h-12 w-full rounded-lg border border-line px-3 disabled:opacity-60"
            />
          </label>
          <PhoneNumberField defaultValue={user.phone} disabled={busy} />
          {["customer", "technician"].includes(user.role) && (
            <PhoneNumberField
              name="secondaryPhone"
              label="Secondary phone number"
              defaultValue={user.secondaryPhone}
              disabled={busy}
            />
          )}
        </div>
        <button
          type="submit"
          disabled={busy || !context}
          className="rounded-lg bg-brand px-5 py-3 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50"
        >
          {busy ? "Saving…" : "Save profile"}
        </button>
        {!context && <p className="text-xs">Design preview only. Changes are not saved.</p>}
      </form>
    </section>
  );
}
