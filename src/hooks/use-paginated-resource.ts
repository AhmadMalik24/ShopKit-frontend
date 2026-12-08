"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useSWRConfig } from "swr";
import { apiPage, type Page } from "@/lib/api";
import { errorMessage } from "@/lib/errors";
import { useSession } from "@/components/dashboard/backend-session";
import { useStoreResource } from "./use-store-resource";
import { useInvalidateStoreReports } from "./use-store-reports";

function pagePath(path: string, limit: number, offset: number) {
  const [base, query] = path.split("?");
  const parameters = new URLSearchParams(query);
  parameters.set("limit", String(limit));
  parameters.set("offset", String(offset));
  return `${base}?${parameters}`;
}

export function usePaginatedResource<T extends { id: string }>(path: string, limit = 5) {
  const session = useSession();
  const { mutate } = useSWRConfig();
  const invalidateReports = useInvalidateStoreReports();
  const loader = useCallback((url: string, init?: RequestInit) => apiPage<T>(url, init), []);
  const resource = useStoreResource<Page<T>>(pagePath(path, limit, 0), {
    items: [], pagination: { limit, offset: 0, count: 0, hasMore: false, nextOffset: null },
  }, { loader, revalidateOnFocus: false });
  const [loadingMore, setLoadingMore] = useState(false);
  const [moreError, setMoreError] = useState("");
  const pending = useRef<AbortController | null>(null);
  const mounted = useRef(false);
  const scope = session?.cacheScope;
  const setData = resource.setData;
  const loadMore = useCallback(async () => {
    const snapshot = resource.data;
    if (pending.current || resource.loading || resource.error || !snapshot.pagination.hasMore || snapshot.pagination.nextOffset === null) return;
    const controller = new AbortController();
    pending.current = controller; setLoadingMore(true); setMoreError("");
    try {
      const next = await apiPage<T>(pagePath(path, limit, snapshot.pagination.nextOffset), {
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(30000)]),
      });
      if (!mounted.current || controller.signal.aborted || pending.current !== controller) return;
      setData(current => {
        if (current !== snapshot) return current;
        const ids = new Set(current.items.map(item => item.id));
        const additions = next.items.filter(item => { if (ids.has(item.id)) return false; ids.add(item.id); return true; });
        return { items: [...current.items, ...additions], pagination: next.pagination };
      });
    } catch (error) {
      if (mounted.current && !controller.signal.aborted) setMoreError(errorMessage(error, "Unable to load more records. Please retry."));
    } finally {
      if (pending.current === controller) { pending.current = null; if (mounted.current) setLoadingMore(false); }
    }
  }, [resource.data, resource.loading, resource.error, path, limit, setData]);

  const reloadFirst = resource.reload;
  const reload = useCallback(async () => {
    pending.current?.abort(); pending.current = null;
    setLoadingMore(false); setMoreError("");
    // Clear the complete-list cache and request marker; reports fetch it on their next mount.
    if (scope) await mutate([scope, path], undefined, { revalidate: true });
    if (path === "/orders") await invalidateReports();
    return reloadFirst();
  }, [mutate, scope, path, reloadFirst, invalidateReports]);

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; pending.current?.abort(); pending.current = null; };
  }, [scope, path, limit]);

  return {
    ...resource, data: resource.data.items,
    error: resource.error || moreError,
    loadMore, loadingMore, hasMore: resource.data.pagination.hasMore,
    reload, retry: resource.error ? reload : moreError ? loadMore : reload,
  };
}
