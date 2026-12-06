import { ProtectedDashboard } from "@/components/auth/ProtectedDashboard";
export default function StaffDashboardPage() {
  return <ProtectedDashboard role="staff" />;
}
