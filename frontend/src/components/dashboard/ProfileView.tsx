import type { WorkspaceProps } from "@/types/dashboard";
import { CustomerAccountSettings } from "@/components/customer/CustomerAccountSettings";

export function ProfileView({ user, data }: WorkspaceProps) {
  return <CustomerAccountSettings user={user} preview={data.preview} />;
}
