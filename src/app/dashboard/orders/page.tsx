"use client";
import { errorMessage } from "@/lib/errors";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  Check, ChevronDown, Download, Edit3, Plus, Search, X,
} from "lucide-react";
import { orderWithinDays } from "@/lib/order-dates";
import { exportCsv } from "@/lib/csv";
import { StoreResourceStatus } from "@/hooks/use-store-resource";
import { usePaginatedResource } from "@/hooks/use-paginated-resource";
import { api, money, type Order as ApiOrder } from "@/lib/api";
import { DashboardHeaderActions } from "@/components/dashboard/dashboard-header-actions";

type OrderStatus = "Shipped" | "Processing" | "Delivered" | "Pending" | "Cancelled" | "Confirmed";
type Order = {
  backendId: string; id: string; customer: string; email: string; date: string; createdAt: string; total: string;
  payment: string; status: OrderStatus;
};

const statusToApi: Record<OrderStatus, string> = { Shipped: "out_for_delivery", Processing: "preparing", Delivered: "delivered", Pending: "pending", Cancelled: "cancelled", Confirmed: "confirmed" };
const toOrder = (o: ApiOrder): Order => ({ backendId: o.id, id: o.order_number, customer: o.customer_name, email: o.customer_phone, createdAt: o.createdAt, date: new Date(o.createdAt).toLocaleDateString(), total: money(o.total_amount), payment: o.payment_status, status: (Object.keys(statusToApi) as OrderStatus[]).find(s => statusToApi[s] === o.status) || "Pending" });
const orderStatuses = ["All status", "Confirmed", "Shipped", "Processing", "Delivered", "Pending", "Cancelled"];
const dateRanges = ["All dates", "Last 3 days", "Last 7 days", "Last 30 days"];

function OrderFilter({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const close = (event: MouseEvent) => { if (ref.current && !ref.current.contains(event.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, []);
  return <div className="orders-filter-menu" ref={ref}>
    <button type="button" className={`orders-filter-button ${open ? "open" : ""}`} onClick={() => setOpen((current) => !current)} aria-expanded={open}>
      <span>Status</span><strong>{value}</strong><ChevronDown size={14} />
    </button>
    {open && <div className="orders-filter-options" role="menu">{orderStatuses.map((status) => <button key={status} type="button" role="menuitem" className={status === value ? "selected" : ""} onClick={() => { onChange(status); setOpen(false); }}>{status}{status === value && <Check size={13} />}</button>)}</div>}
  </div>;
}

function statusClass(status: OrderStatus) {
  return status.toLowerCase();
}

function DateRangeFilter({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const close = (event: MouseEvent) => { if (ref.current && !ref.current.contains(event.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, []);
  return <div className="orders-date-menu" ref={ref}>
    <button type="button" className={`orders-date-button ${open ? "open" : ""}`} onClick={() => setOpen((current) => !current)} aria-expanded={open}>
      <span>Date range</span><strong>{value === "All dates" ? "Any time" : value.replace("Last ", "")}</strong><ChevronDown size={14} />
    </button>
    {open && <div className="orders-date-options" role="menu">{dateRanges.map((range) => <button key={range} type="button" role="menuitem" className={range === value ? "selected" : ""} onClick={() => { onChange(range); setOpen(false); }}>{range}{range === value && <Check size={13} />}</button>)}</div>}
  </div>;
}

export default function OrdersPage() {
  const resource = usePaginatedResource<ApiOrder>("/orders", 5);
  const initialLoading = resource.loading && resource.data.length === 0;
  const orders = useMemo(() => resource.data.map(toOrder), [resource.data]);
  const [saving, setSaving] = useState(false);
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    // Align date filtering with newly received orders, not just the mount time.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, [resource.data]);
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState(orderStatuses[0]);
  const [dateRange, setDateRange] = useState(dateRanges[0]);
  const [selectedOrder, setSelectedOrder] = useState<Order | null>(null);
  const [showNewOrder, setShowNewOrder] = useState(false);
  const loadSentinel = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") { setSelectedOrder(null); setShowNewOrder(false); }
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") { event.preventDefault(); searchRef.current?.focus(); }
    };
    document.addEventListener("keydown", handleKey);
    return () => document.removeEventListener("keydown", handleKey);
  }, []);

  const visibleOrders = useMemo(() => orders.filter((order) => {
    const text = `${order.id} ${order.customer} ${order.email}`.toLowerCase();
    const days = dateRange === dateRanges[1] ? 3 : dateRange === dateRanges[2] ? 7 : dateRange === dateRanges[3] ? 30 : Infinity;
    const withinRange = orderWithinDays(order.createdAt, days, now);
    return text.includes(query.toLowerCase()) && (status === orderStatuses[0] || order.status === status) && withinRange;
  }), [dateRange, orders, query, status, now]);

  const canAutoLoad = !query && !selectedOrder && !saving && status === orderStatuses[0] && dateRange === dateRanges[0];
  const loadMore = resource.loadMore;
  useEffect(() => {
    if (!canAutoLoad || !resource.hasMore || resource.loading || resource.loadingMore || resource.error || !loadSentinel.current || !("IntersectionObserver" in window)) return;
    const observer = new IntersectionObserver(entries => { if (entries.some(entry => entry.isIntersecting)) void loadMore(); }, { rootMargin: "150px" });
    observer.observe(loadSentinel.current);
    return () => observer.disconnect();
  }, [canAutoLoad, resource.hasMore, resource.loading, resource.loadingMore, resource.error, loadMore]);

  const updateStatus = async (nextStatus: OrderStatus) => {
    if (!selectedOrder || saving) return;
    setSaving(true);
    try {
      const updated = await api<ApiOrder>(`/orders/${selectedOrder.backendId}/status`, { method: "PUT", body: JSON.stringify({ status: statusToApi[nextStatus] }) });
      setSelectedOrder(toOrder(updated)); await resource.reload();
    } catch (error) { resource.setError(errorMessage(error, "Unable to update order.")); }
    finally { setSaving(false); }
  };

  return <main className="dashboard-content orders-page"><StoreResourceStatus error={resource.error} loading={resource.loading} retry={() => void resource.retry()} />
    <header className="dashboard-header"><div className="dashboard-heading"><span className="dashboard-eyebrow"><i /> Fulfillment workspace</span><h1>Orders <span>✦</span></h1></div><DashboardHeaderActions /></header>
    <div className="orders-page-intro"><p>Manage, track, and fulfill every customer order from one place.</p><button type="button" className="add-product-button" disabled title="Create orders through your storefront checkout" onClick={() => setShowNewOrder(true)}><Plus size={16} /> New order</button></div>
    <section className="orders-stat-grid" aria-label="Order summary">
      <button className="orders-stat-card" onClick={() => setStatus(orderStatuses[0])}><span>Loaded orders</span><strong>{initialLoading ? "—" : orders.length}</strong><small className="stat-good">From your order history</small></button>
      <button className="orders-stat-card" onClick={() => setStatus("Pending")}><span>Awaiting fulfillment</span><strong>{initialLoading ? "—" : orders.filter(o => ["Pending", "Confirmed", "Processing"].includes(o.status)).length}</strong><small>Among loaded orders</small></button>
      <button className="orders-stat-card" onClick={() => setStatus("Shipped")}><span>In transit</span><strong>{initialLoading ? "—" : orders.filter(o => o.status === "Shipped").length}</strong><small>Among loaded orders</small></button>
      <button className="orders-stat-card"><span>Revenue</span><strong>{initialLoading ? "—" : money(resource.data.filter(o => o.payment_status === "paid").reduce((sum,o) => sum + Number(o.total_amount), 0))}</strong><small className="stat-good">Paid · loaded orders</small></button>
    </section>
    <section className="orders-panel">
      <div className="orders-heading"><div><h2>All orders</h2><p>{initialLoading ? "Loading orders…" : `${visibleOrders.length} shown · ${orders.length} orders loaded`}</p></div><button type="button" className="orders-export-button" disabled={initialLoading} onClick={() => exportCsv("orders.csv", ["Order", "Customer", "Phone", "Date", "Total", "Payment", "Status"], visibleOrders.map(order => [order.id, order.customer, order.email, order.date, order.total, order.payment, order.status]))}><Download size={14} /> Export loaded CSV</button></div>
      <div className="orders-toolbar"><label className="catalog-search"><Search size={16} /><input ref={searchRef} value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search loaded orders by order, customer or phone" /><kbd>⌘K</kbd>{query && <button type="button" onClick={() => setQuery("")} aria-label="Clear search"><X size={13} /></button>}</label><OrderFilter value={status} onChange={setStatus} /><DateRangeFilter value={dateRange} onChange={value => { setNow(Date.now()); setDateRange(value); }} /></div>
      <div className="orders-table-wrap"><table className="orders-table"><thead><tr><th>Order</th><th>Customer</th><th>Date</th><th>Total</th><th>Payment</th><th>Status</th><th /></tr></thead><tbody>{initialLoading && <tr><td colSpan={7} role="status">Loading orders…</td></tr>}{visibleOrders.map((order) => <tr key={order.id} onClick={() => setSelectedOrder(order)} tabIndex={0} onKeyDown={(event) => { if (event.key === "Enter") setSelectedOrder(order); }}><td><strong>{order.id}</strong></td><td><strong>{order.customer}</strong><small>{order.email}</small></td><td>{order.date}</td><td><strong>{order.total}</strong></td><td>{order.payment}</td><td><span className={`order-status ${statusClass(order.status)}`}><i />{order.status}</span></td><td><Edit3 size={14} /></td></tr>)}</tbody></table></div>
      {!initialLoading && visibleOrders.length === 0 && <p className="catalog-empty">No loaded orders match your filters.</p>}
      <div className="orders-pagination">
        <p className="subtle-copy">{resource.hasMore ? "More orders available." : initialLoading ? "Loading order history…" : resource.error ? "Order history could not be loaded." : "No more orders to load."} Search, filters and export apply to loaded orders.</p>
        <div className="orders-pagination-actions">
          <button type="button" className="orders-export-button" disabled={resource.loading || resource.loadingMore || saving} onClick={() => void resource.reload()}>Refresh orders</button>
          {resource.hasMore && <button type="button" className="orders-export-button" disabled={resource.loading || resource.loadingMore || saving} onClick={() => void loadMore()}>{resource.loadingMore ? "Loading more…" : "Load more orders"}</button>}
        </div>
      </div>
      <div ref={loadSentinel} className="orders-load-sentinel" aria-hidden="true" />
    </section>
    {selectedOrder && <div className="product-modal-layer" role="presentation" onMouseDown={(event) => { if (event.currentTarget === event.target) setSelectedOrder(null); }}><section className="order-details-modal" role="dialog" aria-modal="true" aria-labelledby="order-details-title"><button type="button" className="modal-close-button" onClick={() => setSelectedOrder(null)} aria-label="Close order details"><X size={18} /></button><span className={`order-status large ${statusClass(selectedOrder.status)}`}><i />{selectedOrder.status}</span><div className="order-details-content"><span className="dashboard-eyebrow"><i /> Order details</span><h2 id="order-details-title">{selectedOrder.id}</h2><p>{selectedOrder.customer} · {selectedOrder.email}</p><strong>{selectedOrder.total}</strong><div className="order-detail-facts"><span><small>Order date</small><b>{selectedOrder.date}</b></span><span><small>Payment</small><b>{selectedOrder.payment}</b></span><span><small>Fulfillment</small><b>{selectedOrder.status}</b></span></div><label className="order-status-editor">Update status<select disabled={saving} value={selectedOrder.status} onChange={(event) => updateStatus(event.target.value as OrderStatus)}>{orderStatuses.slice(1).map((item) => <option key={item}>{item}</option>)}</select></label><button type="button" className="add-product-button" onClick={() => setSelectedOrder(null)}><Check size={15} /> Done</button></div></section></div>}
    {showNewOrder && <div className="product-modal-layer" role="presentation" onMouseDown={(event) => { if (event.currentTarget === event.target) setShowNewOrder(false); }}><section className="order-details-modal new-order-modal" role="dialog" aria-modal="true" aria-labelledby="new-order-title"><button type="button" className="modal-close-button" onClick={() => setShowNewOrder(false)} aria-label="Close new order"><X size={18} /></button><div className="order-details-content"><span className="dashboard-eyebrow"><i /> Order workspace</span><h2 id="new-order-title">Create new order</h2><p>Add an order manually for a customer.</p><label className="order-form-label">Customer name<input placeholder="e.g. Jamie Lee" /></label><label className="order-form-label">Customer email<input type="email" placeholder="customer@example.com" /></label><label className="order-form-label">Order total<input placeholder="$0.00" /></label><button type="button" className="add-product-button" onClick={() => setShowNewOrder(false)}><Check size={15} /> Create order</button></div></section></div>}
  </main>;
}
