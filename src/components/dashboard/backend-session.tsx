"use client";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { api, ApiError, type Identity } from "@/lib/api";
import { setCheckoutScope } from "@/lib/billing";
const SessionContext = createContext<Identity | null>(null);
export const useSession = () => useContext(SessionContext);
export function BackendSession({ children }: { children: ReactNode }) {
  const router = useRouter();
  const [identity, setIdentity] = useState<Identity | null>(null);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    const signOut = () => { setCheckoutScope(null); router.replace("/login"); };
    window.addEventListener("shopkit-signed-out", signOut);
    api<Identity>("/auth/me").then(value => { if (active) { setCheckoutScope(value); setIdentity(value); setError(""); } }).catch(error => {
      if (!active) return;
      if (error instanceof ApiError && error.status === 401) signOut();
      else setError(error.message);
    });
    return () => { active = false; window.removeEventListener("shopkit-signed-out", signOut); };
  }, [router, attempt]);
  if (error) return <main className="dashboard-content"><p role="alert">{error}</p><button onClick={() => { setError(""); setAttempt(value => value + 1); }}>Retry</button></main>;
  if (!identity) return <main className="dashboard-content" role="status">Connecting to your store…</main>;
  return <SessionContext.Provider value={identity}>{children}</SessionContext.Provider>;
}
