import { LoaderCircle } from "lucide-react";

export function DashboardLoading({ message = "Loading your workspace…" }: { message?: string }) {
  return <main className="dashboard-content dashboard-loading" role="status" aria-live="polite" aria-busy="true">
    <p className="dashboard-loading-message"><LoaderCircle size={18} aria-hidden="true" />{message}</p>
    <div className="dashboard-loading-placeholder" aria-hidden="true">
      <div className="dashboard-loading-cards">{[0, 1, 2, 3].map(index => <span key={index} />)}</div>
      <div className="dashboard-loading-panel">{[0, 1, 2, 3].map(index => <span key={index} />)}</div>
    </div>
  </main>;
}
