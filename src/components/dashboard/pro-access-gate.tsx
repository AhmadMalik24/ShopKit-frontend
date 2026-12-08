"use client";

import Link from "next/link";
import { LockKeyhole, Sparkles } from "lucide-react";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { canVisit, canRetainSubscription } from "@/lib/billing";
import { DashboardLoading } from "./dashboard-loading";
import { useSubscription } from "./subscription-provider";

export function ProAccessGate({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const { subscription, error, loading, checkedAt, refresh } = useSubscription();
  const [now, setNow] = useState(Date.now);
  useEffect(() => { const timer = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(timer); }, []);
  const expiry = subscription?.status === "trialing" ? subscription.trialEndsAt : subscription?.currentPeriodEnd;
  const expired = !!subscription?.access.canUseWorkspace && !!expiry && Date.parse(expiry) <= now;
  const retaining = canRetainSubscription(subscription, checkedAt, now);
  if (["/dashboard/billing", "/dashboard/settings"].includes(pathname)) return <>{children}</>;
  if (loading || (expired && !error)) return <DashboardLoading message="Checking workspace access…" />;
  if (error && !retaining) return <section className="pro-access-gate"><p role="alert">{error}</p><button onClick={() => void refresh()}>Retry</button></section>;
  if (subscription && canVisit(pathname, subscription.access)) return <>{error && <p className="auth-error" role="status">Unable to refresh access. Showing recently verified access. <button onClick={() => void refresh()}>Retry</button></p>}{children}</>;
  const feature = subscription?.access.canUseWorkspace;
  return <section className="pro-access-gate">
    <div className="pro-access-icon"><LockKeyhole size={21} /></div>
    <span className="dashboard-eyebrow"><i /> Your subscription</span>
    <h1>{feature ? "Upgrade to use this feature" : "Choose a plan to continue"}</h1>
    <p>{feature ? "Choose a plan that includes this feature." : "Your trial or paid access has ended. Your store data is saved, and billing and account settings remain available."}</p>
    <Link href="/dashboard/billing" className="pro-access-button"><Sparkles size={15} /> View plans</Link>
    <button type="button" onClick={() => void refresh()}>Refresh access</button>
  </section>;
}
