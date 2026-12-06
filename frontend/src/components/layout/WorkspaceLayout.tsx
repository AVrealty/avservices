import { useRef, useState, type ReactNode } from "react";
import { Link, useLocation } from "react-router-dom";
import brandLogo from "@/assets/images/avrg-logo.png";
import { Icon } from "@/components/common/Icon";
import { AccountMenu, type AccountNavigationProps } from "@/components/layout/AccountMenu";
import { WorkspaceNavigation } from "./WorkspaceNavigation";
import { DashboardHeaderLabelsContext } from "@/components/dashboard/dashboardHeaderContext";
import { WorkspaceBackground } from "./WorkspaceBackground";
import { WorkspaceSidebar } from "./WorkspaceSidebar";
import { useWorkspaceNavigationPreference } from "./useWorkspaceNavigationPreference";
import { DashboardHeaderContext } from "@/components/dashboard/dashboardHeaderContext";
import { NotificationsBell } from "@/components/notifications/NotificationsBell";

export function WorkspaceLayout({
  children,
  role,
  ...account
}: AccountNavigationProps & { children: ReactNode; role: "admin" | "staff" }) {
  const basePath = account.basePath ?? `/${role}`;
  const staff = role === "staff";
  const [headerTarget, setHeaderTarget] = useState<HTMLDivElement | null>(null);
  const menu = useRef<HTMLDialogElement>(null);
  const { pathname } = useLocation();
  const { mode, changeMode, storageUnavailable } = useWorkspaceNavigationPreference(role);
  const sidebar = mode === "sidebar";
  return (
    <div className="relative isolate min-h-screen bg-[radial-gradient(ellipse_at_top_left,#e5eafa,transparent_65%),linear-gradient(135deg,#f5f7fe,#e8edfa)] text-navy">
      <WorkspaceBackground />
      <a
        href="#workspace-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-lg focus:bg-white focus:p-3"
      >
        Skip to content
      </a>
      {sidebar && (
        <aside className="group/sidebar peer/sidebar fixed inset-y-3 left-3 z-40 hidden w-20 transition-[width] duration-200 hover:w-64 focus-within:w-64 motion-reduce:transition-none xl:block">
          <WorkspaceSidebar {...account} basePath={basePath} collapsible />
        </aside>
      )}
      <div
        className={
          sidebar
            ? "transition-[padding-left] duration-200 motion-reduce:transition-none xl:pl-[100px] xl:peer-hover/sidebar:pl-[276px] xl:peer-focus-within/sidebar:pl-[276px]"
            : ""
        }
      >
        <div
          className={`mx-auto ${staff && pathname === "/staff/calendar" ? "max-w-none" : "max-w-[1560px]"} px-4 sm:px-6 ${sidebar ? "xl:px-6" : "xl:px-8"}`}
        >
          <header
            className={`relative z-30 flex min-h-20 flex-wrap items-center justify-between gap-2 border-b border-white/80 py-3 xl:flex-nowrap ${sidebar ? "" : "2xl:grid 2xl:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]"}`}
          >
            <div className="flex shrink-0 items-center gap-3">
              <button
                type="button"
                aria-label="Open navigation"
                onClick={() => menu.current?.showModal()}
                className="grid size-11 place-items-center rounded-xl border border-white bg-white/60 xl:hidden"
              >
                <Icon name="menu" />
              </button>
              <Link to={`${basePath}/dashboard`} className="flex items-center gap-3">
                <img
                  src={brandLogo}
                  alt=""
                  className="h-12 w-12 rounded-xl border border-white bg-white/70 p-1 object-contain shadow-sm"
                />
                <span className="hidden text-lg font-bold tracking-tight sm:block">
                  AV Services
                </span>
                <span className="sr-only sm:hidden">AV Services</span>
              </Link>
            </div>
            {!sidebar && (
              <div className="hidden min-w-0 flex-1 justify-center xl:flex">
                <WorkspaceNavigation basePath={basePath} role={role} />
              </div>
            )}
            <div className="flex shrink-0 items-center gap-2 justify-self-end">
              <label>
                <span className="sr-only">{staff ? "Staff" : "Admin"} navigation layout</span>
                <select
                  value={mode}
                  onChange={(event) =>
                    changeMode(event.target.value === "sidebar" ? "sidebar" : "top")
                  }
                  className="h-11 max-w-32 rounded-xl border border-white bg-white/70 px-2 text-xs font-medium text-navy"
                >
                  <option value="top">Top navigation</option>
                  <option value="sidebar">Sidebar</option>
                </select>
              </label>
              {sidebar ? (
                <NotificationsBell
                  key={account.user.id}
                  userId={account.user.id}
                  preview={account.preview}
                />
              ) : (
                <AccountMenu key={pathname} {...account} />
              )}
            </div>
          </header>
          {storageUnavailable && (
            <p role="status" className="mt-2 text-xs">
              Browser storage is unavailable. This layout preference will last until you reload.
            </p>
          )}
          <dialog
            ref={menu}
            aria-label={staff ? "Staff menu" : "Admin menu"}
            className={
              sidebar
                ? "fixed inset-y-0 left-0 m-0 h-dvh max-h-none w-72 max-w-[90vw] border-0 bg-transparent p-3 backdrop:bg-navy/40 backdrop:backdrop-blur-sm"
                : "fixed inset-x-0 top-4 m-auto w-[calc(100%_-_2rem)] max-w-lg rounded-2xl border border-white bg-slate-50 p-5 shadow-xl backdrop:bg-navy/40 backdrop:backdrop-blur-sm"
            }
          >
            {sidebar ? (
              <>
                <button
                  type="button"
                  aria-label="Close navigation"
                  onClick={() => menu.current?.close()}
                  className="absolute top-4 right-4 z-10 grid size-9 place-items-center rounded-full text-white hover:bg-white/10"
                >
                  <Icon name="close" />
                </button>
                <WorkspaceSidebar
                  {...account}
                  basePath={basePath}
                  onNavigate={() => menu.current?.close()}
                />
              </>
            ) : (
              <>
                <div className="mb-4 flex items-center justify-between">
                  <strong>AV Services</strong>
                  <button
                    type="button"
                    aria-label="Close navigation"
                    onClick={() => menu.current?.close()}
                    className="grid size-11 place-items-center rounded-full hover:bg-white"
                  >
                    <Icon name="close" />
                  </button>
                </div>
                <WorkspaceNavigation
                  role={role}
                  basePath={basePath}
                  mobile
                  onNavigate={() => menu.current?.close()}
                />
              </>
            )}
          </dialog>
          {account.preview && (
            <p className="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-950">
              Design preview. Sample records only; changes are not saved.
            </p>
          )}
          {staff && (
            <div
              ref={setHeaderTarget}
              className="mt-4 rounded-[20px] border border-white bg-white/60 px-5 py-4 shadow-[0_16px_44px_rgba(28,51,94,0.06)] backdrop-blur-xl empty:hidden"
            />
          )}
          <main
            id="workspace-content"
            className={
              staff
                ? "py-5 [&_:is(.rounded-xl,.rounded-2xl).bg-white:not(dialog)]:rounded-[20px] [&_:is(.rounded-xl,.rounded-2xl).bg-white:not(dialog)]:border-white [&_:is(.rounded-xl,.rounded-2xl).bg-white:not(dialog)]:bg-white/60 [&_:is(.rounded-xl,.rounded-2xl).bg-white:not(dialog)]:shadow-[0_16px_44px_rgba(28,51,94,0.06)] [&_:is(.rounded-xl,.rounded-2xl).bg-white:not(dialog)]:backdrop-blur-xl"
                : "pt-4 pb-8 sm:pt-5 sm:pb-10 [&_section.rounded-xl]:rounded-[20px] [&_section.rounded-xl]:border-white [&_section.rounded-xl]:bg-white/60 [&_section.rounded-xl]:shadow-[0_16px_44px_rgba(28,51,94,0.06)] [&_section.rounded-xl]:backdrop-blur-xl"
            }
          >
            <DashboardHeaderContext.Provider value={staff ? headerTarget : undefined}>
              <DashboardHeaderLabelsContext.Provider value={staff}>
                {children}
              </DashboardHeaderLabelsContext.Provider>
            </DashboardHeaderContext.Provider>
          </main>
          <footer
            className={`border-t border-white/80 pt-5 text-xs text-slate-600 ${sidebar || staff ? "pb-6" : "pb-28 xl:pb-6"}`}
          >
            AV Services · American Veterans Realty Group
          </footer>
        </div>
      </div>
      {!sidebar && !staff && (
        <div className="fixed inset-x-3 bottom-3 z-30 rounded-2xl border border-white bg-white/90 p-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] shadow-lg backdrop-blur-xl xl:hidden">
          <WorkspaceNavigation basePath={basePath} role={role} mobile />
        </div>
      )}
    </div>
  );
}
