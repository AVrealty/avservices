import { NavLink } from "react-router-dom";
import { Icon } from "@/components/common/Icon";
import { dashboardNavigation } from "@/config/dashboard";

export function WorkspaceNavigation({
  basePath,
  role,
  mobile = false,
  onNavigate,
}: {
  basePath: string;
  role: "admin" | "staff";
  mobile?: boolean;
  onNavigate?: () => void;
}) {
  return (
    <nav
      aria-label={`${mobile ? "Mobile " : ""}${role} navigation`}
      className={
        mobile
          ? role === "staff"
            ? "grid grid-cols-2 gap-1"
            : "grid grid-cols-4 gap-1"
          : "mx-auto flex w-fit max-w-full items-center gap-1 overflow-x-auto rounded-full border border-white bg-white/60 p-1.5 shadow-sm backdrop-blur-xl"
      }
    >
      {dashboardNavigation[role]
        .filter((item) => item.path !== "profile")
        .map((item) => (
          <NavLink
            key={item.path}
            to={`${basePath}/${item.path}`}
            onClick={onNavigate}
            className={({ isActive }) =>
              `flex min-h-11 items-center justify-center gap-2 rounded-full px-4 py-3 text-xs font-semibold transition-colors ${mobile ? "flex-col rounded-xl px-1 text-center text-[10px]" : "shrink-0 whitespace-nowrap"} ${isActive ? "bg-navy text-white shadow-sm" : "text-slate-600 hover:bg-white hover:text-navy"}`
            }
          >
            <Icon name={item.icon} className="size-4 shrink-0" />
            {item.label}
          </NavLink>
        ))}
    </nav>
  );
}
