import type { ReactNode } from "react";
import { DashboardSidebar } from "@/components/dashboard/dashboard-sidebar";
import { DashboardThemeProvider } from "@/components/dashboard/dashboard-theme";
import { BackendSession } from "@/components/dashboard/backend-session";
import { SubscriptionProvider } from "@/components/dashboard/subscription-provider";
import { ProAccessGate } from "@/components/dashboard/pro-access-gate";

export default function DashboardLayout({ children }: { children: ReactNode }) {
  return (
    <DashboardThemeProvider><BackendSession><SubscriptionProvider>
      <div className="dashboard-app">
        <DashboardSidebar />
        <div className="dashboard-main"><ProAccessGate>{children}</ProAccessGate></div>
      </div>
    </SubscriptionProvider></BackendSession></DashboardThemeProvider>
  );
}
