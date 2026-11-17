import { BackendBilling } from "@/components/dashboard/backend-billing";
import { DashboardHeaderActions } from "@/components/dashboard/dashboard-header-actions";

export default function BillingPage() {
  return <main className="dashboard-content billing-page">
    <header className="dashboard-header"><div className="dashboard-heading"><span className="dashboard-eyebrow"><i /> Account settings</span><h1>Billing &amp; Plan <span>✦</span></h1></div><DashboardHeaderActions /></header>
    <BackendBilling />
  </main>;
}
