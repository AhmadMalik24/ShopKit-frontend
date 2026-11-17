"use client";

import { useRouter } from "next/navigation";
import { useStoreReports } from "@/hooks/use-store-reports";
import { StoreResourceStatus } from "@/hooks/use-store-resource";
import { money } from "@/lib/api";
import { useState } from "react";
import ExpandableCardDemo from "@/components/expandable-card-demo-standard";
import { DemographicsPieChart } from "@/components/dashboard/demographics-pie-chart";
import { RevenueAreaChart } from "@/components/dashboard/revenue-area-chart";
import { OrdersBarChart } from "@/components/dashboard/orders-bar-chart";
import { Calendar } from "@/components/ui/calendar";
import { DashboardHeaderActions } from "@/components/dashboard/dashboard-header-actions";
import { ArrowUpRight, CreditCard, PackageCheck, ShoppingBag, Users } from "lucide-react";

export default function DashboardPage() {
  const router = useRouter();
  const [range, setRange] = useState("Month");
  const reports = useStoreReports(range);
  const topCustomers = reports.topCustomers;
  const [date, setDate] = useState<Date | undefined>(new Date());

  const dailyOrders = reports.resource.data.filter(order => new Date(order.createdAt).toDateString() === date?.toDateString());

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
          <span><small>Net revenue</small><strong>{money(reports.revenue)}</strong><em><ArrowUpRight size={12} /> Paid orders</em></span>
        </article>
        <article className="overview-stat">
          <span className="overview-stat-icon teal"><ShoppingBag size={17} /></span>
          <span><small>Total orders</small><strong>{reports.orders.length}</strong><em><ArrowUpRight size={12} /> Store orders</em></span>
        </article>
        <article className="overview-stat">
          <span className="overview-stat-icon amber"><PackageCheck size={17} /></span>
          <span><small>Fulfillment rate</small><strong>{reports.fulfillment}%</strong><em className="stat-neutral">On track</em></span>
        </article>
        <article className="overview-stat">
          <span className="overview-stat-icon rose"><Users size={17} /></span>
          <span><small>Active customers</small><strong>{reports.customers}</strong><em><ArrowUpRight size={12} /> From orders</em></span>
        </article>
      </section>

      <div className="dashboard-grid">
        <section className="panel revenue-panel">
          <div className="panel-title-row">
            <div>
              <p className="muted-title">Total Revenue</p>
              <strong className="metric">{money(reports.revenue)}</strong>
              <span className="growth-badge">↑ Paid orders</span>
              <p className="subtle-copy">Paid revenue in the selected period</p>
            </div>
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
          <RevenueAreaChart range={range} data={reports.chart} />
        </section>

        <section className="panel calendar-panel">
          <Calendar
            mode="single"
            defaultMonth={date}
            selected={date}
            onSelect={setDate}
            className="dashboard-calendar"
          />
          <div className="calendar-summary">
            <span>Orders</span><strong>{dailyOrders.length}</strong>
            <span>Revenue</span><strong>{money(dailyOrders.filter(o => o.payment_status === "paid").reduce((sum,o) => sum + Number(o.total_amount), 0))}</strong>
          </div>
        </section>

        <section className="panel orders-panel">
          <h2>Orders Breakdown</h2>
          <strong className="orders-number">{reports.orders.length}</strong>
          <p className="growth-copy">Selected period</p>
          <OrdersBarChart data={reports.breakdown} />
        </section>

        <section className="panel products-panel">
          <div className="section-heading">
            <h2>Top Selling Products</h2>
            <button type="button" onClick={() => router.push("/dashboard/products")}>View all <span>→</span></button>
          </div>
          <ExpandableCardDemo presentation="stack" cards={reports.topProducts} />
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
          <ExpandableCardDemo cards={topCustomers} />
        </section>

      </div>
    </main>
  );
}
