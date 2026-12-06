import { lazy, Suspense, useRef, useState } from "react";
import { Icon } from "@/components/common/Icon";
import type { DirectoryPerson, WorkspaceProps } from "@/types/dashboard";
import { DashboardHeader } from "./DashboardHeader";
import { EmptyState } from "./EmptyState";
import { StatusBadge } from "./StatusBadge";
import { UserAvatar } from "./UserAvatar";
import { roleLabels } from "@/config/dashboard";
import { StaffAccountForm } from "@/pages/admin/StaffAccountForm";
import { AccountAccessControls } from "@/pages/admin/AccountAccessControls";
const AdminAccountsPanel = lazy(() =>
  import("@/pages/admin/AdminAccountsPanel").then((module) => ({
    default: module.AdminAccountsPanel,
  })),
);

export function DirectoryView({
  user,
  data,
  section,
}: WorkspaceProps & { section: "technicians" | "customers" | "accounts" }) {
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("All");
  const [selected, setSelected] = useState<DirectoryPerson | null>(null);
  const details = useRef<HTMLDialogElement>(null);
  const titles = {
    technicians: "Technicians",
    customers: "Customers",
    accounts: "User management",
  };
  const descriptions = {
    technicians: "Review technician accounts and professional verification status.",
    customers: "Find customer contact details and their associated service requests.",
    accounts: "Review account roles and access status across AV Services.",
  };
  const eligible = data.people.filter((person) =>
    section === "technicians"
      ? person.role === "technician"
      : section === "customers"
        ? person.role === "customer"
        : true,
  );
  const people = eligible.filter(
    (person) =>
      `${person.fullName} ${person.email}`.toLowerCase().includes(search.toLowerCase()) &&
      (filter === "All" || person.technicianStatus === filter || person.status === filter),
  );
  return (
    <>
      <DashboardHeader title={titles[section]} description={descriptions[section]}>
        {user.role === "admin" && section === "accounts" && <StaffAccountForm />}
      </DashboardHeader>
      {user.role === "admin" && section === "accounts" && !data.preview ? (
        <Suspense
          fallback={
            <p role="status" className="p-6">
              Loading accounts…
            </p>
          }
        >
          <AdminAccountsPanel />
        </Suspense>
      ) : (
        <section className="overflow-hidden rounded-xl border border-line bg-white">
          <div className="flex flex-col gap-3 border-b border-line p-5 sm:flex-row">
            <label className="flex-1">
              <span className="sr-only">Search people</span>
              <input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search by name or email"
                className="h-11 w-full rounded-lg border border-line px-3 text-sm"
              />
            </label>
            <label>
              <span className="sr-only">Filter people</span>
              <select
                value={filter}
                onChange={(event) => setFilter(event.target.value)}
                className="h-11 w-full rounded-lg border border-line bg-white px-3 text-sm"
              >
                {(section === "technicians"
                  ? ["All", "unverified", "verified", "suspended"]
                  : ["All", "active", "suspended"]
                ).map((status) => (
                  <option key={status}>{status}</option>
                ))}
              </select>
            </label>
          </div>
          {people.length ? (
            <div className="divide-y divide-line">
              {people.map((person) => (
                <button
                  key={person.id}
                  onClick={() => {
                    setSelected(person);
                    details.current?.showModal();
                  }}
                  className="flex w-full flex-wrap items-center gap-4 px-5 py-5 text-left hover:bg-slate-50 sm:px-6"
                >
                  <UserAvatar name={person.fullName} />
                  <div className="min-w-0 flex-1">
                    <strong className="block text-sm font-medium">{person.fullName}</strong>
                    <span className="mt-1 block truncate text-xs text-muted">{person.email}</span>
                  </div>
                  <span className="hidden w-24 text-sm text-muted sm:block">
                    {roleLabels[person.role]}
                  </span>
                  <StatusBadge
                    status={
                      section === "accounts"
                        ? person.status
                        : (person.technicianStatus ?? person.status)
                    }
                  />
                  <Icon name="chevron" className="size-4 text-slate-400" />
                </button>
              ))}
            </div>
          ) : (
            <EmptyState
              title={
                data.preview ? "No matching accounts" : "Account directory is not available yet"
              }
              description={
                data.preview
                  ? "Try a different name or status."
                  : "Account records and review tools will be available here when account management opens."
              }
              icon="users"
            />
          )}
        </section>
      )}
      <dialog
        ref={details}
        aria-labelledby="person-title"
        className="fixed inset-0 m-auto max-h-[90dvh] w-[calc(100%_-_2rem)] max-w-lg overflow-y-auto rounded-2xl border border-line bg-white p-6 shadow-xl backdrop:bg-navy/50 sm:p-8"
      >
        <div className="flex items-start justify-between gap-4">
          <h2 id="person-title" className="text-2xl">
            {selected?.fullName ?? "Account details"}
          </h2>
          <button
            type="button"
            aria-label="Close account details"
            onClick={() => details.current?.close()}
            className="grid size-9 shrink-0 place-items-center rounded border border-line"
          >
            <Icon name="close" className="size-4" />
          </button>
        </div>
        {selected && (
          <>
            <p className="mt-2 text-sm">{roleLabels[selected.role]} account</p>
            <dl className="mt-6 divide-y divide-line">
              {[
                ["Email", selected.email],
                ["Phone", selected.phone],
                ["Account status", selected.status],
                ...(selected.technicianStatus
                  ? [["Professional verification", selected.technicianStatus]]
                  : []),
              ].map(([label, value]) => (
                <div key={label} className="py-4">
                  <dt className="text-xs text-muted">{label}</dt>
                  <dd className="mt-1 break-words text-sm font-medium">{value}</dd>
                </div>
              ))}
            </dl>
            <h3 className="mt-5 text-base">Related service requests</h3>
            <ul className="mt-3 space-y-2">
              {data.requests
                .filter(
                  (record) =>
                    record.customer === selected.fullName ||
                    record.technician === selected.fullName,
                )
                .map((record) => (
                  <li key={record.id} className="rounded-lg bg-slate-50 p-3 text-sm">
                    {record.id} · {record.title}
                  </li>
                ))}
            </ul>
            {user.role === "admin" ? (
              <AccountAccessControls key={selected.id} person={selected} currentUserId={user.id} />
            ) : (
              <p className="mt-5 rounded-lg bg-orange-50 p-4 text-sm text-orange-950">
                {selected.role === "technician"
                  ? "Verification criteria and review actions will be available after requirements are confirmed."
                  : "Account changes are not available in this release."}
              </p>
            )}
          </>
        )}
      </dialog>
    </>
  );
}
