"use client";

import { useCallback, useEffect, useRef, useState, type SetStateAction } from "react";
import useSWR, { unstable_serialize, useSWRConfig } from "swr";
import { api, ApiError } from "@/lib/api";
import { errorMessage } from "@/lib/errors";
import { useSession } from "@/components/dashboard/backend-session";
import { UploadLimitDialog } from "@/components/dashboard/upload-limit-dialog";

const FRESH_MS = 60_000;
type CachedResource<T> = { value: T; updatedAt: number };

type ResourceOptions<T> = {
  loader?: (path: string, init?: RequestInit) => Promise<T>;
  revalidateOnFocus?: boolean;
};
export function useStoreResource<T>(path: string, initial: T, options: ResourceOptions<T> = {}) {
  const load: (path: string, init?: RequestInit) => Promise<T> = options.loader ?? api;
  const session = useSession();
  const { cache } = useSWRConfig();
  const [fallback] = useState(initial);
  const [actionError, setError] = useState("");
  const [refreshing, setRefreshing] = useState(false);
  const mounted = useRef(false);
  const pending = useRef<{ controller: AbortController; task: Promise<boolean> } | null>(null);
  const key = session ? [session.cacheScope, path] as const : null;
  const cacheKey = unstable_serialize(key);
  const cached = cache.get(cacheKey)?.data as CachedResource<T> | undefined;
  const editable = path === "/blocks/draft" || path === "/tenants/me";
  const fetcher = useCallback(async (): Promise<CachedResource<T>> => {
    const saved = cache.get(cacheKey)?.data as CachedResource<T> | undefined;
    if (saved && Date.now() - saved.updatedAt < FRESH_MS) return saved;
    return { value: await load(path), updatedAt: Date.now() };
  }, [cache, cacheKey, path, load]);
  const resource = useSWR<CachedResource<T>>(key, fetcher, {
    // Drafts are deliberately reloaded by the editor, never over unsaved work.
    revalidateOnMount: path !== "/blocks/draft" || !cached,
    revalidateOnFocus: options.revalidateOnFocus ?? !editable,
    revalidateOnReconnect: options.revalidateOnFocus ?? !editable,
  });
  const mutate = resource.mutate;
  const setData = useCallback((next: SetStateAction<T>) => {
    void mutate(current => ({
      value: typeof next === "function" ? (next as (previous: T) => T)(current?.value ?? fallback) : next,
      updatedAt: Date.now(),
    }), { revalidate: false });
  }, [mutate, fallback]);

  const reload = useCallback((): Promise<boolean> => {
    if (pending.current) return pending.current.task;
    const controller = new AbortController();
    setRefreshing(true);
    const task = (async () => {
      try {
        await mutate(async () => ({
          value: await load(path, { signal: AbortSignal.any([controller.signal, AbortSignal.timeout(30000)]) }),
          updatedAt: Date.now(),
        }), { revalidate: false, throwOnError: true });
        if (!mounted.current || controller.signal.aborted) return false;
        setError("");
        return true;
      } catch (error) {
        if (mounted.current && !controller.signal.aborted) setError(errorMessage(error, "Unable to load store data."));
        return false;
      } finally {
        if (pending.current?.controller === controller) {
          pending.current = null;
          if (mounted.current) setRefreshing(false);
        }
      }
    })();
    pending.current = { controller, task };
    return task;
  }, [mutate, path, load]);

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; pending.current?.controller.abort(); pending.current = null; };
  }, [cacheKey]);
  const denied = resource.error instanceof ApiError && [401, 403].includes(resource.error.status);
  return {
    data: denied ? fallback : resource.data?.value ?? fallback,
    setData, error: actionError || (resource.error ? errorMessage(resource.error, "Unable to load store data.") : ""),
    setError, loading: resource.isLoading || refreshing, reload,
  };
}
export function StoreResourceStatus({ error, loading, retry }: { error: string; loading: boolean; retry: () => void }) {
  if (/upload limit reached/i.test(error)) return <UploadLimitDialog key={error} error={error} loading={loading} retry={retry} />;
  if (error) return <p className="auth-error" role="alert">{error} <button type="button" className="auth-text-button" onClick={retry}>Retry</button></p>;
  return loading ? <p className="subtle-copy" role="status">Loading your store…</p> : null;
}
