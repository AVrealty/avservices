import type { ReactNode } from "react";
import type { AuthUser } from "@/services/auth";
import { AccountLayout } from "@/components/layout/AccountLayout";
import { WorkspaceLayout } from "@/components/layout/WorkspaceLayout";

export function DashboardShell({
  children,
  ...account
}: {
  user: AuthUser;
  basePath: string;
  children: ReactNode;
  onLogout?: () => void;
  busy?: boolean;
  preview?: boolean;
}) {
  const role = account.user.role;
  if (role === "admin" || role === "staff") {
    return (
      <WorkspaceLayout key={role} role={role} {...account}>
        {children}
      </WorkspaceLayout>
    );
  }
  return <AccountLayout {...account}>{children}</AccountLayout>;
}
