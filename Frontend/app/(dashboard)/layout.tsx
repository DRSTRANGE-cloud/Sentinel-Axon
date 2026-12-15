import { DashboardShell } from "@/components/shell/DashboardShell";
import { dashboardAuthMode } from "@/lib/dashboard-auth";

export const dynamic = "force-dynamic";

export default function DashboardLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <DashboardShell openAccess={dashboardAuthMode() === "off"}>{children}</DashboardShell>;
}
