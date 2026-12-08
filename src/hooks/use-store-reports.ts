"use client";

import { useCallback, useMemo, useState } from "react";
import { useSWRConfig } from "swr";
import { useSession } from "@/components/dashboard/backend-session";
import { useStoreResource } from "./use-store-resource";
import { dashboardSummaryPath, presentDashboardSummary, type DashboardSummary } from "@/lib/store-reports";

export function useStoreReports(range = "Month", month?: string) {
  const [timezone] = useState(() => Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC");
  const resource = useStoreResource<DashboardSummary | null>(dashboardSummaryPath(range, timezone, month), null);
  const reports = useMemo(() => presentDashboardSummary(resource.data), [resource.data]);
  return { resource, ...reports };
}

export function useInvalidateStoreReports() {
  const { mutate } = useSWRConfig();
  const scope = useSession()?.cacheScope;
  return useCallback(() => mutate(
    key => Array.isArray(key) && key[0] === scope && typeof key[1] === "string" && key[1].startsWith("/dashboard/summary?"),
    undefined,
    { revalidate: true, throwOnError: false },
  ), [mutate, scope]);
}
