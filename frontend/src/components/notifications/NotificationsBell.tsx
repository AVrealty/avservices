import { useContext, useEffect, useId, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Icon } from "@/components/common/Icon";
import { api, errorMessage } from "@/services/auth";
import { DashboardSessionContext } from "@/components/dashboard/dashboardSessionContext";
import { usePublicSession } from "@/components/auth/publicSessionContext";

type Notice = {
  id: string;
  title: string;
  body: string;
  href: string;
  createdAt: string;
  readAt: string | null;
};
type Inbox = {
  userId: string;
  notifications: Notice[];
  unread: number;
  asOf: string;
  hasMore: boolean;
};
export function NotificationsBell({
  userId,
  preview = false,
  onOpen,
}: {
  userId: string;
  preview?: boolean;
  onOpen?: () => void;
}) {
  const workspace = useContext(DashboardSessionContext),
    publicContext = usePublicSession();
  const session = workspace?.session ?? publicContext.session;
  const csrfToken = session?.user.id === userId ? session.csrfToken : undefined;
  const [open, setOpen] = useState(false),
    [data, setData] = useState<Inbox | null>(null),
    [error, setError] = useState(""),
    [page, setPage] = useState(1),
    [retry, setRetry] = useState(0),
    [busy, setBusy] = useState(false);
  const root = useRef<HTMLDivElement>(null),
    button = useRef<HTMLButtonElement>(null),
    id = useId();
  useEffect(() => {
    if (preview || !csrfToken) return;
    let active = true,
      loading = false;
    async function load() {
      if (loading || document.visibilityState === "hidden") return;
      loading = true;
      try {
        const result = await api<Inbox>(`/notifications?page=${page}`);
        if (result.userId !== userId) throw new Error("Your account changed. Reload this page.");
        if (active) {
          setData(result);
          setError("");
        }
      } catch (cause) {
        if (active) setError(errorMessage(cause));
      } finally {
        loading = false;
      }
    }
    void load();
    const timer = window.setInterval(() => void load(), 30000),
      focus = () => void load();
    window.addEventListener("focus", focus);
    document.addEventListener("visibilitychange", focus);
    return () => {
      active = false;
      window.clearInterval(timer);
      window.removeEventListener("focus", focus);
      document.removeEventListener("visibilitychange", focus);
    };
  }, [userId, csrfToken, page, retry, preview]);
  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
        button.current?.focus();
      }
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);
  async function mark(notice?: Notice) {
    if (!csrfToken || busy || !data) return;
    setBusy(true);
    setError("");
    try {
      await api(notice ? `/notifications/${notice.id}/read` : "/notifications/read-all", {
        body: notice ? {} : { before: data.asOf },
        csrfToken,
      });
      setData(
        (previous) =>
          previous && {
            ...previous,
            unread: notice ? Math.max(0, previous.unread - (notice.readAt ? 0 : 1)) : 0,
            notifications: previous.notifications.map((row) =>
              !notice || row.id === notice.id ? { ...row, readAt: new Date().toISOString() } : row,
            ),
          },
      );
      setRetry((value) => value + 1);
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setBusy(false);
    }
  }
  const current = data?.userId === userId ? data : null;
  return (
    <div
      ref={root}
      className="relative"
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}
    >
      <button
        ref={button}
        type="button"
        aria-label={`Notifications${current?.unread ? `, ${current.unread} unread` : ""}`}
        aria-expanded={open}
        aria-controls={id}
        className="relative grid size-11 shrink-0 place-items-center rounded-full hover:bg-slate-50"
        onClick={() => {
          if (!open) onOpen?.();
          setOpen((value) => !value);
        }}
      >
        <Icon name="bell" className="size-5" />
        {!!current?.unread && (
          <span className="absolute top-0 right-0 min-w-4 rounded-full bg-brand px-1 text-[10px] leading-4 font-semibold text-white">
            {current.unread > 99 ? "99+" : current.unread}
          </span>
        )}
      </button>
      {open && (
        <section
          id={id}
          aria-label="Notifications"
          className="absolute top-full -right-12 z-50 w-80 max-w-[calc(100vw-2rem)] rounded-xl border border-line bg-white p-4 shadow-xl sm:right-0"
        >
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base">Notifications</h2>
            <button
              disabled={busy || !current?.unread}
              onClick={() => void mark()}
              className="text-xs font-semibold text-brand underline disabled:opacity-40"
            >
              Mark all read
            </button>
          </div>
          {error && (
            <div role="alert" className="mt-3 text-sm text-red-700">
              {error}{" "}
              <button className="underline" onClick={() => setRetry((value) => value + 1)}>
                Retry
              </button>
            </div>
          )}
          {!current && !error && !preview && (
            <p role="status" className="mt-4 text-sm">
              Loading notifications…
            </p>
          )}
          {(preview || current?.notifications.length === 0) && (
            <p className="mt-4 text-sm">No notifications yet.</p>
          )}
          {current && (
            <>
              <ul className="mt-3 max-h-[60vh] space-y-1 overflow-y-auto">
                {current.notifications.map((notice) => (
                  <li
                    key={notice.id}
                    className={`rounded-lg p-3 ${notice.readAt ? "bg-white" : "bg-blue-50"}`}
                  >
                    <Link
                      to={notice.href}
                      onClick={() => {
                        setOpen(false);
                        if (!notice.readAt) void mark(notice);
                      }}
                      className="block"
                    >
                      <p className="text-sm font-semibold text-navy">{notice.title}</p>
                      <p className="mt-1 text-xs">{notice.body}</p>
                      <time dateTime={notice.createdAt} className="mt-2 block text-[11px]">
                        {new Date(notice.createdAt).toLocaleString()}
                      </time>
                    </Link>
                    {!notice.readAt && (
                      <button
                        disabled={busy}
                        className="mt-2 text-xs font-medium text-brand underline"
                        onClick={() => void mark(notice)}
                      >
                        Mark as read
                      </button>
                    )}
                  </li>
                ))}
              </ul>
              <div className="mt-3 flex justify-between border-t border-line pt-3 text-xs">
                <button
                  disabled={page === 1}
                  onClick={() => setPage((value) => value - 1)}
                  className="underline disabled:opacity-30"
                >
                  Newer
                </button>
                <button
                  disabled={!current.hasMore}
                  onClick={() => setPage((value) => value + 1)}
                  className="underline disabled:opacity-30"
                >
                  Older
                </button>
              </div>
            </>
          )}
        </section>
      )}
    </div>
  );
}
