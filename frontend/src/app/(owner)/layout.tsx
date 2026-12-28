import { DashboardLayout } from "@/components/DashboardLayout";
import { SeedPerson } from "@/components/SeedPerson";

export default function OwnerLayout({ children }: { children: React.ReactNode }) {
  return <SeedPerson><DashboardLayout allow={["OWNER", "MANAGER", "AGENT"]}>{children}</DashboardLayout></SeedPerson>;
}
