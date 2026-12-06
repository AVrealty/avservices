import { useParams, useSearchParams } from "react-router-dom";
import { DashboardShell } from "@/components/dashboard/DashboardShell";
import { DashboardWorkspace } from "@/components/dashboard/DashboardWorkspace";
import NotFoundPage from "@/pages/common/NotFoundPage";
import type { Role } from "@/services/auth";
import { previewWorkspace } from "./dashboardFixtures";

export default function DashboardPreview() {
  const { role } = useParams();
  const [params] = useSearchParams();
  if (!import.meta.env.DEV || !["customer", "technician", "staff", "admin"].includes(role ?? ""))
    return <NotFoundPage />;
  const { user, data } = previewWorkspace(
    role as Role,
    params.get("verification") === "unverified",
  );
  const basePath = `/preview/${role}`;
  return (
    <DashboardShell key={basePath} user={user} basePath={basePath} preview>
      <DashboardWorkspace key={basePath} user={user} basePath={basePath} data={data} />
    </DashboardShell>
  );
}
