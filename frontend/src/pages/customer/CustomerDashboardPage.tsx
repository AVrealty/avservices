import { ProtectedDashboard } from "@/components/auth/ProtectedDashboard";
export default function CustomerDashboardPage() {
  return <ProtectedDashboard role="customer" />;
}
