import { useEffect, useId, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Icon } from "@/components/common/Icon";
import { UserAvatar } from "@/components/dashboard/UserAvatar";
import type { AuthUser } from "@/services/auth";
import { NotificationsBell } from "@/components/notifications/NotificationsBell";

export type AccountNavigationProps = {
  user: AuthUser;
  basePath?: string;
  onLogout?: () => void;
  busy?: boolean;
  preview?: boolean;
};

export function AccountMenu({
  user,
  basePath = `/${user.role}`,
  onLogout,
  busy,
  preview,
}: AccountNavigationProps) {
  const technician = user.role === "technician";
  const [panel, setPanel] = useState<"account" | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const accountButton = useRef<HTMLButtonElement>(null);
  const id = useId();
  useEffect(() => {
    if (!panel) return;
    function outside(event: PointerEvent) {
      if (!root.current?.contains(event.target as Node)) setPanel(null);
    }
    function escape(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      accountButton.current?.focus();
      setPanel(null);
    }
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [panel]);
  return (
    <div
      ref={root}
      className="flex items-center gap-1 sm:gap-3"
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setPanel(null);
      }}
    >
      <NotificationsBell
        key={user.id}
        userId={user.id}
        preview={preview}
        onOpen={() => setPanel(null)}
      />
      <div
        className="relative"
        onMouseEnter={() => setPanel("account")}
        onMouseLeave={() => setPanel((current) => (current === "account" ? null : current))}
      >
        <button
          ref={accountButton}
          type="button"
          aria-label="Account menu"
          aria-expanded={panel === "account"}
          aria-controls={`${id}-account`}
          onClick={() => setPanel("account")}
          className="flex min-h-11 items-center gap-2 rounded-full p-1 hover:bg-slate-50"
        >
          <UserAvatar name={user.fullName} url={user.avatarUrl} small />
          <span className="hidden max-w-24 truncate text-sm font-medium xl:block">
            {user.fullName.split(" ")[0]}
          </span>
          <Icon name="chevron" className="hidden size-3 rotate-90 sm:block" />
        </button>
        {panel === "account" && (
          <div id={`${id}-account`} className="absolute top-full right-0 z-50 w-64 pt-2">
            <div className="rounded-xl border border-line bg-white p-2 shadow-xl">
              <div className="border-b border-line px-3 py-3">
                <p className="truncate text-sm font-semibold text-navy">{user.fullName}</p>
                <p className="mt-1 truncate text-xs">{user.email}</p>
              </div>
              <Link
                to={`${basePath}/profile`}
                onClick={() => setPanel(null)}
                className="flex items-center gap-3 rounded-lg px-3 py-3 text-sm hover:bg-slate-50"
              >
                <Icon name="user" className="size-4" />
                {technician ? "My profile" : "Account management"}
              </Link>
              <button
                type="button"
                disabled={busy || !onLogout}
                onClick={onLogout}
                className="flex w-full items-center gap-3 rounded-lg px-3 py-3 text-sm text-brand hover:bg-rose-50 disabled:opacity-50"
              >
                <Icon name="logout" className="size-4" />
                {busy ? "Logging out…" : "Log out"}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
