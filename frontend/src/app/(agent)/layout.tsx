import { DashboardLayout } from "@/components/DashboardLayout";
import { SeedPerson } from "@/components/SeedPerson";

export default function AgentLayout({ children }: { children: React.ReactNode }) {
  return <SeedPerson><DashboardLayout allow={["AGENT"]}>{children}</DashboardLayout></SeedPerson>;
}
