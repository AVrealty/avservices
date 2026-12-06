import { useContext, useRef, useState } from "react";
import { DashboardSessionContext } from "./dashboardSessionContext";
import { AuthNotice, type AuthNoticeTone } from "@/components/auth/AuthNotice";
import { api, authErrorTone, errorMessage, type AuthUser } from "@/services/auth";

export function ProfilePictureEditor({ user }: { user: AuthUser }) {
  const context = useContext(DashboardSessionContext),
    input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ tone: AuthNoticeTone; message: string } | null>(null);
  async function save(remove = false) {
    if (!context || busy || (!remove && !file)) return;
    setBusy(true);
    setFeedback(null);
    try {
      const result = await api<{ user: AuthUser; message: string }>(
        remove ? "/profile/avatar/remove" : "/profile/avatar",
        { ...(remove ? { body: {} } : { file: file! }), csrfToken: context.session.csrfToken },
      );
      context.updateProfile(result.user);
      setFile(null);
      if (input.current) input.current.value = "";
      setFeedback({ tone: "success", message: result.message });
    } catch (error) {
      setFeedback({ tone: authErrorTone(error), message: errorMessage(error) });
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="mt-6 border-t border-line pt-6">
      <h3 className="text-base font-semibold">Profile picture</h3>
      <p id="profile-picture-help" className="mt-3 text-xs text-slate-500">
        JPG, PNG, or WebP, up to 5 MB.
      </p>
      {feedback && (
        <AuthNotice tone={feedback.tone} message={feedback.message} className="mt-5" autoFocus />
      )}
      <label className="mt-5 block text-sm font-medium">
        Choose profile picture
        <input
          ref={input}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          aria-describedby="profile-picture-help"
          disabled={busy || !context}
          className="mt-2 block w-full rounded-lg border border-dashed border-slate-300 bg-slate-50 p-3 text-xs text-slate-600 file:mr-2 file:rounded-md file:border-0 file:bg-white file:px-2 file:py-1.5 file:text-xs file:font-semibold file:text-navy disabled:opacity-60"
          onChange={(event) => {
            const selected = event.target.files?.[0];
            setFeedback(null);
            setFile(null);
            if (!selected) return;
            if (
              !["image/jpeg", "image/png", "image/webp"].includes(selected.type) ||
              selected.size === 0 ||
              selected.size > 5 * 1024 * 1024
            ) {
              event.target.value = "";
              setFeedback({
                tone: "error",
                message: "Choose a JPG, PNG, or WebP picture up to 5 MB.",
              });
              return;
            }
            setFile(selected);
          }}
        />
      </label>
      {file && <p className="mt-3 break-words text-xs">Selected: {file.name}</p>}
      <div className="mt-4 flex flex-wrap gap-3">
        <button
          type="button"
          disabled={busy || !file || !context}
          onClick={() => void save()}
          className="rounded-lg border border-line px-4 py-2.5 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-50"
        >
          {busy ? "Please wait…" : "Upload picture"}
        </button>
        {user.avatarUrl && (
          <button
            type="button"
            disabled={busy || !context}
            onClick={() => void save(true)}
            className="rounded-lg border border-red-200 px-4 py-2.5 text-sm font-medium text-red-800 disabled:opacity-50"
          >
            Remove picture
          </button>
        )}
      </div>
    </section>
  );
}
