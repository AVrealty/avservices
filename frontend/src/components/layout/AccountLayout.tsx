import type { ReactNode } from "react";
import { useLocation } from "react-router-dom";
import { Navbar } from "@/components/layout/Navbar";
import { Footer } from "@/components/layout/Footer";
import { Container } from "@/components/common/Container";
import type { AccountNavigationProps } from "./AccountMenu";

export function AccountLayout({
  children,
  preview,
  ...account
}: AccountNavigationProps & { children: ReactNode; preview?: boolean }) {
  const { pathname } = useLocation();
  const basePath = account.basePath ?? `/${account.user.role}`;
  const section = pathname.slice(basePath.length).split("/")[1];
  const reducedTopSpacing =
    ["customer", "technician"].includes(account.user.role) &&
    (["requests", "appointments", "dashboard", "profile", "jobs", "schedule"].includes(section) ||
      pathname.replace(/\/$/, "") === `${basePath}/estimates`);
  return (
    <div className="min-h-screen bg-paper">
      <Navbar account={{ ...account, preview }} />
      {preview && (
        <div className="border-b border-orange-200 bg-orange-50 px-5 py-3 text-center text-sm text-orange-950">
          <strong>Design preview.</strong> Sample records only. Changes are not saved.
        </div>
      )}
      <Container className={reducedTopSpacing ? "pt-4 pb-10 sm:pt-5 sm:pb-14" : "py-10 sm:py-14"}>
        {children}
      </Container>
      <Footer account={account} />
    </div>
  );
}
