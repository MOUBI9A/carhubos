import { AdminCodeNotice } from "@/components/AdminCodeNotice";
import { DashboardLayout } from "@/components/DashboardLayout";

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return (
    <DashboardLayout allow={["ROOT_ADMIN"]}>
      <AdminCodeNotice />
      {children}
    </DashboardLayout>
  );
}
