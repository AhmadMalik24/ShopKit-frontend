"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronDown, Download, Search, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { exportCsv } from "@/lib/csv";
import { useStoreReports } from "@/hooks/use-store-reports";
import { StoreResourceStatus } from "@/hooks/use-store-resource";
import { RevenueAreaChart } from "@/components/dashboard/revenue-area-chart";
import { money } from "@/lib/api";
import { DashboardHeaderActions } from "@/components/dashboard/dashboard-header-actions";

const ranges = ["This year", "Last 30 days", "Last 90 days"];
function RangeMenu({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const close = (event: MouseEvent) => { if (ref.current && !ref.current.contains(event.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, []);
  return <div className="analytics-range-menu" ref={ref}><button type="button" className={`analytics-range-button ${open ? "open" : ""}`} onClick={() => setOpen((current) => !current)} aria-expanded={open}><span>Range</span><strong>{value}</strong><ChevronDown size={14} /></button>{open && <div className="analytics-range-options" role="menu">{ranges.map((range) => <button key={range} role="menuitem" type="button" className={range === value ? "selected" : ""} onClick={() => { onChange(range); setOpen(false); }}>{range}{range === value && "✓"}</button>)}</div>}</div>;
}

export default function AnalyticsPage() {
  const router = useRouter();
  const [range, setRange] = useState(ranges[0]);
  const reports = useStoreReports(range);
  const sources: Array<[string, number, "purple" | "cyan"]> = [];
  const topProducts: Array<[string, string, number]> = reports.topProducts.map(p => [p.title, p.price, reports.revenue ? Number(p.price.replace(/[^0-9.]/g, "")) / reports.revenue * 100 : 0]);
  const [query, setQuery] = useState("");
  const searchRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setQuery("");
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") { event.preventDefault(); searchRef.current?.focus(); }
    };
    document.addEventListener("keydown", handleKey);
    return () => document.removeEventListener("keydown", handleKey);
  }, []);
  return <main className="dashboard-content analytics-page"><StoreResourceStatus error={reports.resource.error} loading={reports.resource.loading} retry={() => void reports.resource.reload()} />
    <header className="dashboard-header"><div className="dashboard-heading"><span className="dashboard-eyebrow"><i /> Intelligence workspace</span><h1>Analytics <span>✦</span></h1></div><DashboardHeaderActions /></header>
    <div className="analytics-page-intro"><p>Explore sales, traffic, conversion, and product performance.</p><div className="analytics-actions"><label className="analytics-search"><Search size={15} /><input ref={searchRef} value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search reports..." /><kbd>⌘K</kbd>{query && <button type="button" onClick={() => setQuery("")} aria-label="Clear search"><X size={13} /></button>}</label><button type="button" className="analytics-export" onClick={() => exportCsv("analytics.csv", ["Date", "Paid revenue", "Previous period revenue"], reports.chart.map(day => [day.date, day.desktop, day.mobile]))}><Download size={14} /> Export</button></div></div>
    <section className="analytics-stat-grid"><button className="analytics-stat-card"><span>Total revenue</span><strong>{money(reports.revenue)}</strong><small className="stat-good">Paid orders</small></button><button className="analytics-stat-card"><span>Total orders</span><strong>{reports.orders.length}</strong><small className="stat-good">Selected period</small></button><button className="analytics-stat-card"><span>Conversion rate</span><strong>—</strong><small className="stat-good">Traffic unavailable</small></button><button className="analytics-stat-card"><span>Avg. order value</span><strong>{money(reports.averageOrderValue)}</strong><small className="stat-good">Paid orders only</small></button></section>
    <section className="analytics-main-grid"><article className="analytics-chart-card"><div className="analytics-card-heading"><div><h2>Revenue over time</h2><p>{range} performance</p></div><RangeMenu value={range} onChange={setRange} /></div><div className="analytics-chart"><div className="analytics-grid-lines" /><RevenueAreaChart range={range} data={reports.chart} /><div className="analytics-chart-labels">{reports.chart.filter((_,index) => index % Math.max(1, Math.floor(reports.chart.length / 8)) === 0).slice(0,8).map(day => <span key={day.date}>{new Date(`${day.date}T12:00:00`).toLocaleDateString(undefined, {month:"short",day:"numeric"})}</span>)}</div></div><div className="analytics-legend"><span><i className="purple-dot" />Current period</span><span><i className="yellow-dot" />Previous period</span></div></article>
      <article className="analytics-side-card"><div className="analytics-card-heading"><div><h2>Traffic sources</h2><p>Traffic tracking is not available yet.</p></div></div>{sources.map(([name, percent, tone]) => <div className="traffic-source" key={name}><div><strong>{name}</strong><b>{percent}%</b></div><div className="traffic-track"><span className={tone} style={{ width: `${percent}%` }} /></div></div>)}</article>
    </section>
    <section className="top-products-card"><div className="analytics-card-heading"><div><h2>Top products</h2><p>Revenue contribution by product</p></div><button type="button" className="analytics-link" onClick={() => router.push("/dashboard/products")}>View products →</button></div>{topProducts.filter(([name]) => !query || name.toLowerCase().includes(query.toLowerCase())).map(([name, amount, width]) => <div className="top-product-row" key={name}><div><strong>{name}</strong><b>{amount}</b></div><div className="traffic-track"><span style={{ width: `${width}%` }} /></div></div>)}</section>
  </main>;
}
