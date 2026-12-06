import { ProtectedDashboard } from "@/components/auth/ProtectedDashboard";
export default function TechnicianDashboardPage() {
  return <ProtectedDashboard role="technician" />;
}
