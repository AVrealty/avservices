import { Link, NavLink } from "react-router-dom";
import { Icon } from "@/components/common/Icon";
import { UserAvatar } from "@/components/dashboard/UserAvatar";
import { dashboardNavigation } from "@/config/dashboard";
import type { AccountNavigationProps } from "@/components/layout/AccountMenu";

export function WorkspaceSidebar({
  user,
  basePath = "/admin",
  onLogout,
  busy,
  onNavigate,
  collapsible = false,
}: AccountNavigationProps & { onNavigate?: () => void; collapsible?: boolean }) {
  const labelClass = collapsible
    ? "w-0 overflow-hidden whitespace-nowrap opacity-0 transition-opacity duration-150 group-hover/sidebar:w-auto group-hover/sidebar:opacity-100 group-focus-within/sidebar:w-auto group-focus-within/sidebar:opacity-100 motion-reduce:transition-none"
    : "whitespace-nowrap";
  return (
    <div className="relative isolate flex h-full min-h-0 flex-col overflow-hidden rounded-[26px_40px_26px_26px] border border-white/30 bg-linear-to-br from-[#243f68] via-[#102b52] to-[#0d2342] text-white shadow-[0_16px_35px_#102b5230,inset_0_1px_6px_#ffffff30]">
      <svg
        aria-hidden="true"
        viewBox="0 0 220 400"
        preserveAspectRatio="xMidYMax slice"
        className="pointer-events-none absolute inset-x-0 bottom-0 -z-10 h-96 w-full opacity-25"
      >
        {[0, 1, 2].map((stripe) => (
          <path
            key={stripe}
            d={`M-50 ${260 + stripe * 70} Q90 ${250 + stripe * 70} 270 ${95 + stripe * 70}`}
            fill="none"
            stroke={stripe % 2 ? "#f4f6ff" : "#cf1938"}
            strokeWidth="38"
          />
        ))}
        {[
          { x: 35, y: 130 },
          { x: 95, y: 100 },
          { x: 155, y: 140 },
          { x: 70, y: 175 },
        ].map(({ x, y }) => (
          <path
            key={x}
            transform={`translate(${x} ${y})`}
            d="m0-13 4 9 10 1-8 7 3 10-9-6-9 6 3-10-8-7 10-1z"
            fill="#b8caea"
          />
        ))}
      </svg>
      <Link
        to={`${basePath}/dashboard`}
        onClick={onNavigate}
        aria-label="AV Services overview"
        className="mx-4 mt-5 mb-6 flex min-h-11 items-center gap-3 rounded-lg px-2"
      >
        <span className="shrink-0 text-2xl font-extrabold tracking-tighter">
          A<span className="text-rose-500">V</span>
        </span>
        <span className={`${labelClass} text-sm font-semibold`}>AV Services</span>
      </Link>
      <nav
        aria-label={`${user.role} sidebar navigation`}
        className="min-h-0 flex-1 space-y-2 overflow-x-hidden overflow-y-auto px-3 pb-4"
      >
        {dashboardNavigation[user.role]
          .filter((item) => item.path !== "profile")
          .map((item) => (
            <NavLink
              key={item.path}
              to={`${basePath}/${item.path}`}
              onClick={onNavigate}
              aria-label={item.label}
              className={({ isActive }) =>
                `flex min-h-12 items-center gap-3 rounded-xl px-3 py-3 text-sm transition-colors ${isActive ? "bg-linear-to-b from-[#ed3049] to-[#ba0927] font-semibold text-white shadow-[0_4px_14px_#cf193850,inset_0_1px_0_#ffffff40]" : "text-blue-100 hover:bg-white/10 hover:text-white"}`
              }
            >
              <Icon name={item.icon} className="size-5" />
              <span className={labelClass}>{item.label}</span>
            </NavLink>
          ))}
      </nav>
      <div className="shrink-0 space-y-1 border-t border-white/15 bg-[#102b52]/80 p-3 backdrop-blur-sm">
        <div className="mb-2 flex items-center gap-3 px-2 py-2">
          <UserAvatar name={user.fullName} url={user.avatarUrl} small />
          <span className={`${labelClass} truncate text-sm font-medium`}>{user.fullName}</span>
        </div>
        <NavLink
          to={`${basePath}/profile`}
          onClick={onNavigate}
          aria-label="Account management"
          className={({ isActive }) =>
            `flex min-h-11 items-center gap-3 rounded-lg px-3 py-2 text-sm ${isActive ? "bg-white/15 text-white" : "text-blue-100 hover:bg-white/10"}`
          }
        >
          <Icon name="user" className="size-5" />
          <span className={labelClass}>Account management</span>
        </NavLink>
        <button
          type="button"
          disabled={busy || !onLogout}
          onClick={onLogout}
          aria-label={busy ? "Logging out…" : "Log out"}
          className="flex min-h-11 w-full items-center gap-3 rounded-lg px-3 py-2 text-sm text-rose-100 hover:bg-white/10 disabled:opacity-50"
        >
          <Icon name="logout" className="size-5" />
          <span className={labelClass}>{busy ? "Logging out…" : "Log out"}</span>
        </button>
      </div>
    </div>
  );
}
