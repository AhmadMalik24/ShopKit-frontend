"use client";

import { useRouter } from "next/navigation";
import { reportDay } from "@/lib/store-reports";
import { useStoreReports } from "@/hooks/use-store-reports";
import { StoreResourceStatus } from "@/hooks/use-store-resource";
import { money } from "@/lib/api";
import { useState } from "react";
import dynamic from "next/dynamic";
import { DeferredContent } from "@/components/dashboard/deferred-content";

const ExpandableCardDemo = dynamic(() => import("@/components/expandable-card-demo-standard"), {
  loading: () => <div style={{ minHeight: 280 }} role="status" aria-label="Loading cards" />,
});
import { DemographicsPieChart, RevenueAreaChart, OrdersBarChart } from "@/components/dashboard/lazy-charts";
import { Calendar } from "@/components/ui/calendar";
import { DashboardHeaderActions } from "@/components/dashboard/dashboard-header-actions";
import { CreditCard, PackageCheck, ShoppingBag, Users } from "lucide-react";

export default function DashboardPage() {
  const router = useRouter();
  const [range, setRange] = useState("Month");
  const [date, setDate] = useState<Date | undefined>(new Date());
  const [month, setMonth] = useState(new Date());
  const reports = useStoreReports(range, reportDay(month).slice(0, 7));
  const topCustomers = reports.topCustomers;
  const dailyTotals = reports.calendar.find(day => day.date === (date ? reportDay(date) : ""));

  return (
    <main className="dashboard-content">
      <header className="dashboard-header">
        <div className="dashboard-heading">
          <span className="dashboard-eyebrow"><i /> Live workspace</span>
          <h1>Dashboard Overview <span>✦</span></h1>
        </div>
        <DashboardHeaderActions />
      </header>

      <StoreResourceStatus error={reports.resource.error} loading={reports.resource.loading} retry={() => void reports.resource.reload()} />
      <section className="overview-stats" aria-label="Store performance">
        <article className="overview-stat">
          <span className="overview-stat-icon blue"><CreditCard size={17} /></span>
          <span><small>Net revenue</small><strong>{money(reports.revenue)}</strong></span>
        </article>
        <article className="overview-stat">
          <span className="overview-stat-icon teal"><ShoppingBag size={17} /></span>
          <span><small>Total orders</small><strong>{reports.orderCount}</strong></span>
        </article>
        <article className="overview-stat">
          <span className="overview-stat-icon amber"><PackageCheck size={17} /></span>
          <span><small>Fulfillment rate</small><strong>{reports.fulfillment}%</strong></span>
        </article>
        <article className="overview-stat">
          <span className="overview-stat-icon rose"><Users size={17} /></span>
          <span><small>Active customers</small><strong>{reports.customers}</strong></span>
        </article>
      </section>

      <div className="dashboard-grid">
        <section className="panel revenue-panel">
          <div className="panel-title-row">
            <p className="muted-title">Total Revenue</p>
            <div className="range-toggle" role="group" aria-label="Revenue range">
              {["Week", "Month", "Year"].map((item) => (
                <button
                  type="button"
                  key={item}
                  className={range === item ? "selected" : ""}
                  onClick={() => setRange(item)}
                >
                  {item}
                </button>
              ))}
            </div>
          </div>
          <strong className="metric">{money(reports.revenue)}</strong>
          <RevenueAreaChart range={range} data={reports.chart} />
        </section>

        <section className="panel calendar-panel">
          <Calendar
            mode="single"
            month={month}
            onMonthChange={setMonth}
            selected={date}
            onSelect={setDate}
            className="dashboard-calendar"
          />
          <div className="calendar-summary">
            <span>Orders</span><strong>{dailyTotals?.orders ?? 0}</strong>
            <span>Revenue</span><strong>{money(dailyTotals?.paidRevenue ?? 0)}</strong>
          </div>
        </section>

        <section className="panel orders-panel">
          <h2>Orders Breakdown</h2>
          <strong className="orders-number">{reports.orderCount}</strong>
          <OrdersBarChart data={reports.breakdown} />
        </section>

        <section className="panel products-panel">
          <div className="section-heading">
            <h2>Top Selling Products</h2>
            <button type="button" onClick={() => router.push("/dashboard/products")}>View all <span>→</span></button>
          </div>
          <DeferredContent fallback={<div style={{ minHeight: 280 }} />}><ExpandableCardDemo presentation="stack" cards={reports.topProducts} /></DeferredContent>
        </section>

        <section className="panel demographics-panel">
          <h2>Demographics</h2>
          <DemographicsPieChart data={reports.demographics} />
        </section>

        <section className="panel customers-panel">
          <div className="section-heading">
            <h2>Top Customers</h2>
            <button type="button" onClick={() => router.push("/dashboard/customers")}>View all <span>→</span></button>
          </div>
          <DeferredContent fallback={<div style={{ minHeight: 280 }} />}><ExpandableCardDemo cards={topCustomers} /></DeferredContent>
        </section>

      </div>
    </main>
  );
}
