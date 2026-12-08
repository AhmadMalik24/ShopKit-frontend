"use client";

import dynamic from "next/dynamic";
import { memo, type ComponentProps } from "react";
import type { RevenueAreaChart as RevenueChartType } from "./revenue-area-chart";
import type { OrdersBarChart as OrdersChartType } from "./orders-bar-chart";
import type { DemographicsPieChart as DemographicsChartType } from "./demographics-pie-chart";
import { DeferredContent } from "./deferred-content";

function ChartPlaceholder({ className }: { className: string }) {
  return <div className={className} style={className === "demographics-chart" ? { minHeight: 310 } : undefined} role="status" aria-label="Loading chart" />;
}

const RevenueChart = dynamic(() => import("./revenue-area-chart").then(module => module.RevenueAreaChart), {
  loading: () => <ChartPlaceholder className="revenue-chart" />,
});
const OrdersChart = dynamic(() => import("./orders-bar-chart").then(module => module.OrdersBarChart), {
  loading: () => <ChartPlaceholder className="orders-chart" />,
});
const DemographicsChart = dynamic(() => import("./demographics-pie-chart").then(module => module.DemographicsPieChart), {
  loading: () => <ChartPlaceholder className="demographics-chart" />,
});

export const RevenueAreaChart = memo(function RevenueAreaChart(props: ComponentProps<typeof RevenueChartType>) {
  return <DeferredContent fallback={<ChartPlaceholder className="revenue-chart" />}><RevenueChart {...props} /></DeferredContent>;
});

export const OrdersBarChart = memo(function OrdersBarChart(props: ComponentProps<typeof OrdersChartType>) {
  return <DeferredContent className="deferred-orders-chart" fallback={<ChartPlaceholder className="orders-chart" />}><OrdersChart {...props} /></DeferredContent>;
});

export const DemographicsPieChart = memo(function DemographicsPieChart(props: ComponentProps<typeof DemographicsChartType>) {
  return <DeferredContent fallback={<ChartPlaceholder className="demographics-chart" />}><DemographicsChart {...props} /></DeferredContent>;
});
