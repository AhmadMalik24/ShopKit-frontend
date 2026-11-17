"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "@/lib/api";

export function useStoreResource<T>(path: string, initial: T) {
  const [data, setData] = useState<T>(initial);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const pending = useRef<AbortController | null>(null);
  const version = useRef(0);
  const mounted = useRef(false);
  const reload = useCallback(async (): Promise<boolean> => {
    pending.current?.abort(); const controller = new AbortController(); pending.current = controller;
    const requestVersion = ++version.current;
    setLoading(true);
    try {
      const value = await api<T>(path, { signal: AbortSignal.any([controller.signal, AbortSignal.timeout(30000)]) });
      if (!mounted.current || requestVersion !== version.current) return false;
      setData(value); setError(""); return true;
    } catch (error) {
      if (mounted.current && requestVersion === version.current && !controller.signal.aborted) setError(error instanceof Error ? error.message : "Unable to load store data.");
      return false;
    } finally { if (mounted.current && requestVersion === version.current) setLoading(false); }
  }, [path]);
  const dispose = useCallback(() => { mounted.current = false; version.current++; pending.current?.abort(); }, []);
  useEffect(() => {
    // Start external I/O once per path; sequence/abort guards prevent update loops.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    mounted.current = true; void reload();
    return dispose;
  }, [reload, dispose]);
  return { data, setData, error, setError, loading, reload };
}
export function StoreResourceStatus({ error, loading, retry }: { error: string; loading: boolean; retry: () => void }) {
  if (error) return <p className="auth-error" role="alert">{error} <button type="button" className="auth-text-button" onClick={retry}>Retry</button></p>;
  return loading ? <p className="subtle-copy" role="status">Loading your store…</p> : null;
}
