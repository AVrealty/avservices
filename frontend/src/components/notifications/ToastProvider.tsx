import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { ToastContext, type ToastMessage } from "./toastContext";

type Entry = ToastMessage & { revision: number };
const appearance = {
  success: { title: "Success", colors: "border-green-300 bg-green-50 text-green-950", icon: "✓" },
  error: {
    title: "Unable to continue",
    colors: "border-red-300 bg-red-50 text-red-950",
    icon: "!",
  },
  warning: {
    title: "Please note",
    colors: "border-orange-300 bg-orange-50 text-orange-950",
    icon: "!",
  },
};

export function ToastProvider({ children }: { children: ReactNode }) {
  const [entries, setEntries] = useState<Entry[]>([]);
  const show = useCallback((notice: ToastMessage) => {
    setEntries((previous) => {
      const existing = previous.find((entry) => entry.id === notice.id);
      if (
        existing?.message === notice.message &&
        existing.tone === notice.tone &&
        existing.children === notice.children
      )
        return previous;
      const updated = {
        ...notice,
        revision: existing
          ? existing.revision +
            Number(existing.message !== notice.message || existing.tone !== notice.tone)
          : 0,
      };
      return existing
        ? previous.map((entry) => (entry.id === notice.id ? updated : entry))
        : [updated, ...previous];
    });
  }, []);
  const dismiss = useCallback((id: string) => {
    setEntries((previous) =>
      previous.some((entry) => entry.id === id)
        ? previous.filter((entry) => entry.id !== id)
        : previous,
    );
  }, []);
  const context = useMemo(() => ({ show, dismiss }), [show, dismiss]);
  return (
    <ToastContext.Provider value={context}>
      {children}
      <ToastViewport entries={entries} dismiss={dismiss} />
    </ToastContext.Provider>
  );
}

function ToastViewport({ entries, dismiss }: { entries: Entry[]; dismiss: (id: string) => void }) {
  const [host, setHost] = useState<HTMLElement | null>(null);
  useEffect(() => {
    // Keep notifications in the active modal's top layer and keyboard scope.
    const updateHost = () => {
      const dialogs = document.querySelectorAll<HTMLDialogElement>("dialog[open]");
      const next = dialogs.item(dialogs.length - 1) ?? document.body;
      setHost((previous) => (previous === next ? previous : next));
    };
    updateHost();
    const observer = new MutationObserver(updateHost);
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["open"],
    });
    return () => observer.disconnect();
  }, []);
  if (!host || !entries.length) return null;
  return createPortal(
    <section
      aria-label="Notifications"
      className="pointer-events-none fixed inset-x-4 top-[max(1rem,env(safe-area-inset-top))] z-[200] flex max-h-[calc(100dvh-2rem)] flex-col gap-3 overflow-y-auto sm:left-auto sm:w-[25rem]"
    >
      {entries.map((entry) => (
        <ToastCard key={`${entry.id}:${entry.revision}`} entry={entry} dismiss={dismiss} />
      ))}
    </section>,
    host,
  );
}

function ToastCard({ entry, dismiss }: { entry: Entry; dismiss: (id: string) => void }) {
  const actionable = Boolean(entry.children) && entry.tone !== "success";
  const style = appearance[entry.tone];
  useEffect(() => {
    const timer = window.setTimeout(() => dismiss(entry.id), 2000);
    return () => window.clearTimeout(timer);
  }, [entry.id, dismiss]);
  return (
    <div
      role={entry.tone === "error" ? "alert" : "status"}
      aria-atomic="true"
      data-tone={entry.tone}
      className={`pointer-events-auto flex shrink-0 gap-3 rounded-xl border border-l-4 p-4 text-sm shadow-lg ${style.colors}`}
    >
      <span
        aria-hidden="true"
        className="flex size-6 shrink-0 items-center justify-center rounded-full border border-current font-bold"
      >
        {style.icon}
      </span>
      <div className="min-w-0 flex-1 break-words">
        <p className="font-semibold text-inherit">{style.title}</p>
        <p className="mt-1 whitespace-pre-wrap text-inherit">{entry.message}</p>
        {entry.children && (
          <div className="mt-3 flex flex-wrap items-center gap-4">{entry.children}</div>
        )}
      </div>
      {!actionable && (
        <button
          type="button"
          onClick={() => dismiss(entry.id)}
          aria-label={`Dismiss ${entry.tone} notification`}
          className="-mt-1 -mr-1 flex size-8 shrink-0 items-center justify-center rounded-lg text-xl hover:bg-black/5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-current"
        >
          <span aria-hidden="true">×</span>
        </button>
      )}
    </div>
  );
}
