import { ProtectedDashboard } from "@/components/auth/ProtectedDashboard";
export default function AdminDashboardPage() {
  return <ProtectedDashboard role="admin" />;
}
