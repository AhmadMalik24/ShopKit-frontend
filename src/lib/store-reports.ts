import { money } from "./api";

export type DashboardSummary = {
  period: { range: string; timezone: string; startDate: string; endDate: string; month: string };
  totalRevenue: number;
  totalOrders: number;
  paidOrders: number;
  averageOrderValue: number;
  fulfillmentRate: number;
  customers: number;
  returningCustomers: number;
  returningCustomerPercent: number;
  revenueChart: { date: string; revenue: number; previousRevenue: number }[];
  ordersBreakdown: { status: string; count: number }[];
  topProducts: { name: string; revenue: number; units: number; productId: string | null; description: string | null; image: string | null }[];
  topCustomers: { name: string; orders: number; revenue: number }[];
  calendar: { month: string; days: { date: string; orders: number; paidRevenue: number }[] };
};

export const reportDay = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;

export function dashboardSummaryPath(range: string, timezone: string, month?: string) {
  const ranges: Record<string, string> = { Week: "week", Month: "month", Year: "year", "This year": "year", "Last 30 days": "month", "Last 90 days": "90days" };
  const query = new URLSearchParams({ range: ranges[range] ?? "month", timezone });
  if (month) query.set("month", month);
  return `/dashboard/summary?${query}`;
}

/** Adapt the server's aggregates to existing presentation components, without recalculating reports. */
export function presentDashboardSummary(summary: DashboardSummary | null) {
  return {
    revenue: summary?.totalRevenue ?? 0,
    orderCount: summary?.totalOrders ?? 0,
    averageOrderValue: summary?.averageOrderValue ?? 0,
    fulfillment: String(summary?.fulfillmentRate ?? 0),
    customers: summary?.customers ?? 0,
    chart: (summary?.revenueChart ?? []).map(day => ({ date: day.date, desktop: day.revenue, mobile: day.previousRevenue })),
    breakdown: (summary?.ordersBreakdown ?? []).map(item => ({ month: item.status.replaceAll("_", " "), desktop: item.count, mobile: 0 })),
    topProducts: (summary?.topProducts ?? []).map(product => ({
      icon: "✦", tone: "purple" as const, title: product.name, description: "Paid sales",
      price: money(product.revenue), content: product.description || product.name, image: product.image ?? undefined,
    })),
    topCustomers: (summary?.topCustomers ?? []).map(person => ({
      icon: "👤", tone: "purple" as const, title: person.name, description: `${person.orders} orders`,
      price: money(person.revenue), content: "Paid orders in the selected period.",
    })),
    demographics: [
      { group: "Returning", visitors: summary?.returningCustomerPercent ?? 0, color: "var(--purple)" },
      { group: "New customers", visitors: summary?.customers ? 100 - summary.returningCustomerPercent : 0, color: "var(--yellow)" },
    ],
    calendar: summary?.calendar.days ?? [],
  };
}
