import { useContext, useRef, useState } from "react";
import { Icon } from "@/components/common/Icon";
import { DashboardSessionContext } from "@/components/dashboard/dashboardSessionContext";
import { AuthNotice, type AuthNoticeTone } from "@/components/auth/AuthNotice";
import { api, authErrorTone, errorMessage } from "@/services/auth";
import type { StaffResult } from "@/services/staff";

export function StaffAccountForm({ inline = false }: { inline?: boolean }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const context = useContext(DashboardSessionContext);
  const [busy, setBusy] = useState(false);
  const [created, setCreated] = useState(false);
  const [feedback, setFeedback] = useState<{ tone: AuthNoticeTone; message: string } | null>(null);
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!context || busy || created) return;
    const form = event.currentTarget;
    const fields = new FormData(form);
    setBusy(true);
    setFeedback(null);
    try {
      const result = await api<StaffResult>("/admin/staff", {
        csrfToken: context.session.csrfToken,
        body: { fullName: fields.get("fullName"), email: fields.get("email") },
      });
      setCreated(true);
      form.reset();
      setFeedback({
        tone: result.delivery === "accepted" ? "success" : "warning",
        message: result.message,
      });
      context.refreshStaff();
    } catch (error) {
      setFeedback({ tone: authErrorTone(error), message: errorMessage(error) });
    } finally {
      setBusy(false);
    }
  }
  const content = (
    <>
      <div className="flex items-start justify-between gap-4">
        <h2 id="create-staff-title" className={inline ? "text-lg font-bold" : "text-2xl"}>
          Create staff account
        </h2>
        {!inline && (
          <button
            type="button"
            onClick={() => dialog.current?.close()}
            aria-label="Close staff account form"
            className="grid size-9 place-items-center rounded border border-line"
          >
            <Icon name="close" className="size-4" />
          </button>
        )}
      </div>
      {feedback && (
        <AuthNotice tone={feedback.tone} message={feedback.message} className="mt-5" autoFocus />
      )}
      {created ? (
        <button
          type="button"
          onClick={() => {
            if (inline) {
              setCreated(false);
              setFeedback(null);
            } else {
              dialog.current?.close();
            }
          }}
          className="mt-5 rounded-lg border border-line px-4 py-3 text-sm"
        >
          {inline ? "Create another staff account" : "Done"}
        </button>
      ) : (
        <form className="mt-4 space-y-3" aria-busy={busy} onSubmit={submit}>
          <label className="block text-sm font-medium">
            Full name
            <input
              name="fullName"
              autoComplete="off"
              required
              maxLength={150}
              className="mt-2 h-11 w-full rounded-lg border border-line px-3"
            />
          </label>
          <label className="block text-sm font-medium">
            Email address
            <input
              name="email"
              type="email"
              autoComplete="off"
              required
              maxLength={254}
              className="mt-2 h-11 w-full rounded-lg border border-line px-3"
            />
          </label>
          <p className="text-xs">
            {context
              ? "A temporary password will be emailed to the staff member. They must change it before accessing their dashboard."
              : "Design preview only. This form does not save an account."}
          </p>
          <button
            type="submit"
            disabled={!context || busy}
            className="rounded-lg bg-brand px-5 py-3 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50"
          >
            {busy ? "Creating account…" : "Create staff account"}
          </button>
        </form>
      )}
    </>
  );
  if (inline) {
    return <section className="rounded-xl border border-white bg-white/60 p-4">{content}</section>;
  }
  return (
    <>
      <button
        type="button"
        onClick={() => {
          setCreated(false);
          setFeedback(null);
          dialog.current?.showModal();
        }}
        className="inline-flex items-center gap-2 rounded-lg bg-brand px-4 py-3 text-sm font-semibold text-white hover:bg-brand-dark"
      >
        <Icon name="plus" className="size-4" />
        Create staff account
      </button>
      <dialog
        ref={dialog}
        aria-labelledby="create-staff-title"
        className="fixed inset-0 m-auto max-h-[90dvh] w-[calc(100%_-_2rem)] max-w-lg overflow-y-auto rounded-2xl border border-line bg-white p-6 shadow-xl backdrop:bg-navy/50 sm:p-8"
      >
        {content}
      </dialog>
    </>
  );
}
