import { useContext, useEffect, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import { api, ApiError, errorMessage, type Role } from "@/services/auth";
import { DashboardSessionContext } from "@/components/dashboard/dashboardSessionContext";
import { AuthNotice } from "@/components/auth/AuthNotice";

type Conversation = {
  viewerId: string;
  hasMore: boolean;
  messages: {
    id: string;
    senderName: string;
    senderRole: string;
    body: string;
    createdAt: string;
  }[];
};
export function AssignmentMessages({
  id,
  name,
  role,
  closed,
}: {
  id: string;
  name: string;
  role: Role;
  closed: boolean;
}) {
  const context = useContext(DashboardSessionContext),
    viewerId = context?.session.user.id;
  const location = useLocation();
  const [result, setResult] = useState<Conversation | null>(null),
    [error, setError] = useState(""),
    [body, setBody] = useState(""),
    [busy, setBusy] = useState(false),
    [uncertain, setUncertain] = useState(false),
    [page, setPage] = useState(1),
    [retry, setRetry] = useState(0);
  const pending = useRef<{ operationKey: string; body: string } | null>(null),
    running = useRef(false);
  useEffect(() => {
    let active = true,
      loading = false;
    async function load() {
      if (loading || document.visibilityState === "hidden") return;
      loading = true;
      try {
        const data = await api<Conversation>(
          `/service-work/assignments/${id}/messages?page=${page}`,
        );
        if (data.viewerId !== viewerId) throw new Error("Your account changed. Reload this page.");
        if (active) {
          setResult(data);
          setError("");
        }
      } catch (cause) {
        if (active) setError(errorMessage(cause));
      } finally {
        loading = false;
      }
    }
    void load();
    const timer = window.setInterval(() => void load(), 30000);
    const focus = () => void load();
    window.addEventListener("focus", focus);
    document.addEventListener("visibilitychange", focus);
    return () => {
      active = false;
      window.clearInterval(timer);
      window.removeEventListener("focus", focus);
      document.removeEventListener("visibilitychange", focus);
    };
  }, [id, page, retry, viewerId, location.key]);
  async function send() {
    if (!context || running.current || (!pending.current && !body.trim())) return;
    pending.current ??= { operationKey: crypto.randomUUID(), body: body.trim() };
    running.current = true;
    setBusy(true);
    setError("");
    try {
      const data = await api<Conversation>(`/service-work/assignments/${id}/messages`, {
        body: pending.current,
        csrfToken: context.session.csrfToken,
      });
      if (data.viewerId !== viewerId) throw new Error("Your account changed. Reload this page.");
      pending.current = null;
      setBody("");
      setUncertain(false);
      setPage(1);
      setResult(data);
    } catch (cause) {
      const retryable = !(cause instanceof ApiError) || !cause.status || cause.status >= 500;
      if (!retryable) pending.current = null;
      setUncertain(retryable);
      setError(errorMessage(cause));
    } finally {
      running.current = false;
      setBusy(false);
    }
  }
  return (
    <section className="rounded-lg border border-line p-5" aria-label={`Conversation with ${name}`}>
      <h3 className="text-base">
        {role === "technician" ? "Messages with staff" : `Messages · ${name}`}
      </h3>
      {error && (
        <AuthNotice tone="error" message={error} className="mt-3">
          <button
            type="button"
            className="underline"
            onClick={() => (uncertain ? void send() : setRetry((value) => value + 1))}
          >
            {uncertain ? "Retry message" : "Refresh messages"}
          </button>
        </AuthNotice>
      )}
      {!result && !error && (
        <p role="status" className="mt-3 text-sm">
          Loading messages…
        </p>
      )}
      {result?.viewerId === viewerId && result && (
        <>
          <ol className="mt-4 max-h-96 space-y-3 overflow-y-auto">
            {result.messages.map((message) => (
              <li key={message.id} className="rounded-lg bg-slate-50 p-3">
                <p className="text-xs font-semibold text-navy">
                  {message.senderName} · {message.senderRole}
                </p>
                <p className="mt-1 whitespace-pre-wrap break-words text-sm">{message.body}</p>
                <time className="mt-2 block text-xs" dateTime={message.createdAt}>
                  {new Date(message.createdAt).toLocaleString()}
                </time>
              </li>
            ))}
          </ol>
          {!result.messages.length && <p className="mt-3 text-sm">No messages yet.</p>}
          <div className="mt-3 flex gap-4 text-xs">
            <button
              disabled={!result.hasMore}
              className="underline disabled:opacity-30"
              onClick={() => setPage((value) => value + 1)}
            >
              Older messages
            </button>
            <button
              disabled={page === 1}
              className="underline disabled:opacity-30"
              onClick={() => setPage((value) => value - 1)}
            >
              Newer messages
            </button>
          </div>
        </>
      )}
      {role !== "admin" && !closed && (
        <form
          className="mt-4"
          onSubmit={(event) => {
            event.preventDefault();
            void send();
          }}
        >
          <label className="block text-sm font-medium">
            Message
            <textarea
              disabled={busy || uncertain}
              required
              maxLength={2000}
              value={body}
              onChange={(event) => setBody(event.target.value)}
              rows={3}
              className="mt-2 w-full rounded border border-line p-3"
            />
          </label>
          <button
            disabled={busy || uncertain || !body.trim()}
            className="mt-3 rounded bg-navy px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-40"
          >
            {busy ? "Sending…" : "Send message"}
          </button>
        </form>
      )}
    </section>
  );
}
