"use client";
import {
  createContext,
  useContext,
  useEffect,
  useState,
  useMemo,
  type ReactNode,
} from "react";
import { useRouter } from "next/navigation";
import { getCachedSession, loadSession, ApiError, type Identity, type SessionSnapshot } from "@/lib/api";
import { DashboardLoading } from "./dashboard-loading";
import { SessionRecovery } from "./session-recovery";
import { SWRConfig } from "swr";
import { setCheckoutScope } from "@/lib/billing";
type SessionIdentity = Identity & { sessionCheckedAt: number; cacheScope: string };
const SessionContext = createContext<SessionIdentity | null>(null);
function SessionCache({ children }: { children: ReactNode }) {
  const config = useMemo(() => ({ provider: () => new Map(), dedupingInterval: 2_000, focusThrottleInterval: 5_000, shouldRetryOnError: false }), []);
  return <SWRConfig value={config}>{children}</SWRConfig>;
}
export const useSession = () => useContext(SessionContext);
export function BackendSession({ children }: { children: ReactNode }) {
  const router = useRouter();
  const [snapshot, setSnapshot] = useState<SessionSnapshot | null>(getCachedSession);
  const session = useMemo(() => snapshot ? {
    ...snapshot.identity,
    sessionCheckedAt: snapshot.checkedAt,
    cacheScope: `${snapshot.identity.user.id || snapshot.identity.user.email}:${snapshot.identity.tenant?.id || snapshot.identity.tenant?.slug || ""}:${snapshot.version}`,
  } : null, [snapshot]);
  const [error, setError] = useState("");
  const [retryAt, setRetryAt] = useState(0);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    const signOut = () => {
      setSnapshot(null);
      setCheckoutScope(null);
      router.replace("/login");
    };
    const updateSession = () => {
      const current = getCachedSession(false);
      if (current && active) { setSnapshot(current); setCheckoutScope(current.identity); }
    };
    window.addEventListener("shopkit-session-updated", updateSession);
    window.addEventListener("shopkit-signed-out", signOut);
    loadSession()
      .then((value) => {
        if (active) {
          setCheckoutScope(value.identity);
          setSnapshot(value);
          setError("");
          setRetryAt(0);
        }
      })
      .catch((error) => {
        if (!active) return;
        if (error instanceof ApiError && error.status === 401) signOut();
        else {
          setError(error instanceof Error ? error.message : "Unable to restore your session. Please try again.");
          setRetryAt(error instanceof ApiError && error.status === 429 ? Date.now() + (error.retryAfterSeconds ?? 60) * 1000 : 0);
        }
      });
    return () => {
      active = false;
      window.removeEventListener("shopkit-session-updated", updateSession);
      window.removeEventListener("shopkit-signed-out", signOut);
    };
  }, [router, attempt]);
  if (error)
    return (
      <SessionRecovery message={error} retryAt={retryAt}
          retry={() => {
            setError("");
            setRetryAt(0);
            setAttempt((value) => value + 1);
          }}
      />
    );
  if (!session)
    return (
      <DashboardLoading message="Restoring your session…" />
    );
  return (
    <SessionContext.Provider value={session}>
      <SessionCache key={session.cacheScope}>
        {children}
      </SessionCache>
    </SessionContext.Provider>
  );
}
