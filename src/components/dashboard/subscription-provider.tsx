"use client";
import { errorMessage } from "@/lib/errors";

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { api, updateSessionSubscription } from "@/lib/api";
import type { Subscription } from "@/lib/billing";
import { createSubscriptionVerifier, type BillingOperation, type PendingSubscriptionPayment, type VerificationPhase } from "@/lib/subscription-verification";
import { useSession } from "./backend-session";

type PaymentTarget = Pick<PendingSubscriptionPayment, "subscriptionId" | "plan" | "operationId">;
const SubscriptionContext = createContext<{
  subscription: Subscription | null;
  error: string;
  loading: boolean;
  checkedAt: number;
  verification: VerificationPhase;
  verificationMessage: string;
  refresh: () => Promise<void>;
  rememberPayment: (target: PaymentTarget) => void;
  beginVerification: (target?: PaymentTarget) => void;
  cancelVerification: () => void;
} | null>(null);

export function SubscriptionProvider({ children }: { children: ReactNode }) {
  const identity = useSession();
  const storageKey = `shopkit-pending-subscription:${identity?.user.email}:${identity?.tenant?.slug}`;
  const initial = identity?.tenant?.subscription ?? null;
  const initialCheckedAt = initial ? identity?.sessionCheckedAt ?? 0 : 0;
  const [subscription, setSubscription] = useState<Subscription | null>(initial);
  const [checkedAt, setCheckedAt] = useState(initialCheckedAt);
  const lastChecked = useRef(initialCheckedAt);
  const lastAttempt = useRef(0);
  const refreshInFlight = useRef<Promise<void> | null>(null);
  const current = useRef<Subscription | null>(initial);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(!initial);
  const [verification, setVerification] = useState<VerificationPhase>("idle");
  const [verificationMessage, setVerificationMessage] = useState("");
  const verifier = useRef<ReturnType<typeof createSubscriptionVerifier> | null>(null);
  const targetRef = useRef<PendingSubscriptionPayment | null>(null);
  const revision = useRef(0);
  const mounted = useRef(false);

  const applySubscription = useCallback((value: Subscription) => {
    const now = Date.now();
    current.current = value; lastChecked.current = now;
    setSubscription(value); setCheckedAt(now); setError("");
    updateSessionSubscription(value);
  }, []);

  const clearStored = useCallback(() => {
    try { window.sessionStorage.removeItem(storageKey); } catch { /* In-memory verification still works. */ }
  }, [storageKey]);
  const rememberPayment = useCallback((target: PaymentTarget) => {
    revision.current++;
    const pending = { ...target, startedAt: Date.now() };
    targetRef.current = pending;
    try { window.sessionStorage.setItem(storageKey, JSON.stringify(pending)); } catch { /* Storage can be unavailable. */ }
  }, [storageKey]);
  const cancelVerification = useCallback(() => {
    revision.current++;
    verifier.current?.stop(); verifier.current = null;
    targetRef.current = null; clearStored(); setVerification("idle"); setVerificationMessage("");
  }, [clearStored]);
  const beginVerification = useCallback((target?: PaymentTarget) => {
    if (verifier.current && (!target || (targetRef.current?.subscriptionId === target.subscriptionId && targetRef.current.plan === target.plan))) {
      void verifier.current.check();
      return;
    }
    if (target && (!targetRef.current || targetRef.current.subscriptionId !== target.subscriptionId || targetRef.current.plan !== target.plan)) rememberPayment(target);
    const pending = targetRef.current;
    if (!pending) return;
    if ((pending.nextCheckAt ?? 0) > Date.now()) {
      setVerification("review");
      setVerificationMessage(`Please wait until ${new Date(pending.nextCheckAt!).toLocaleTimeString()} before checking this payment again.`);
      return;
    }
    pending.paused = false;
    revision.current++;
    verifier.current?.stop();
    setError(""); setVerificationMessage("");
    // Background verification must not replace the workspace with a loading screen.
    setLoading(false);
    const instance = createSubscriptionVerifier(pending, {
      read: signal => api<BillingOperation>(`/billing/operations/${encodeURIComponent(pending.operationId || pending.subscriptionId)}`, { signal: AbortSignal.any([signal, AbortSignal.timeout(15_000)]) }),
      onLookupError: () => {
        if (!mounted.current) return;
        pending.paused = true; targetRef.current = pending;
        try { window.sessionStorage.setItem(storageKey, JSON.stringify(pending)); } catch { /* Same-tab recovery remains available. */ }
        setVerification("review");
        if (!current.current) setError("Unable to load subscription access. Refresh billing status to retry.");
        setVerificationMessage("This payment could not be checked. Refresh billing status or contact support before paying again.");
        verifier.current = null;
      },
      onWaiting: (value, phase) => {
        if (!mounted.current) return;
        setVerification(phase);
        // On a reload there is no in-memory snapshot; show the backend's current
        // state once, then keep it until the specific purchased plan is verified.
        if (!current.current && value) { applySubscription(value); }
      },
      onStopped: (operation, phase) => {
        if (!mounted.current) return;
        applySubscription(operation.subscription);
        setVerification(phase);
        const reason = operation.reason.replaceAll("_", " ");
        setVerificationMessage(phase === "review"
          ? `Payment needs review (${reason}). Use Refresh billing status to check again or contact support. Do not pay again.`
          : `Payment was not verified (${reason}). ${operation.canRetryPayment ? "Retry the same plan to resume its existing payment, or use Manage billing." : "Use Manage billing or contact support before starting another payment."}`);
        if (phase === "review") {
          pending.paused = true;
          pending.nextCheckAt = Date.now() + Math.max((operation.pollAfterSeconds ?? 0) * 1000, Date.parse(operation.nextCheckAt ?? "") - Date.now() || 0);
          try { window.sessionStorage.setItem(storageKey, JSON.stringify(pending)); } catch { /* In-memory marker remains. */ }
        }
        if (phase === "unsuccessful") { targetRef.current = null; clearStored(); }
        verifier.current = null;
      },
      onConfirmed: value => {
        if (!mounted.current) return;
        applySubscription(value);
        setVerification("confirmed"); targetRef.current = null;
        clearStored(); verifier.current = null;
      },
    });
    verifier.current = instance;
    void instance.check();
  }, [clearStored, rememberPayment, storageKey, applySubscription]);

  const refresh = useCallback(async (background = false) => {
    if (targetRef.current && !verifier.current && !(background && targetRef.current.paused)) beginVerification();
    if (verifier.current) { await verifier.current.check(); return; }
    const now = Date.now();
    const value = current.current;
    const expiry = value?.status === "trialing" ? value.trialEndsAt : value?.currentPeriodEnd;
    const expired = !!value?.access.canUseWorkspace && !!expiry && Date.parse(expiry) <= now;
    if (background && value && !expired && now - lastChecked.current < 60_000) return;
    if (refreshInFlight.current) return refreshInFlight.current;
    if (background && now - lastAttempt.current < 5_000) return;
    lastAttempt.current = now;
    const version = ++revision.current;
    if (!value) setLoading(true);
    const pending = (async () => {
      try {
        const subscription = await api<Subscription>("/billing/subscription");
        if (!mounted.current || version !== revision.current) return;
        applySubscription(subscription);
      } catch (error) {
        if (!mounted.current || version !== revision.current) return;
        setError(errorMessage(error, "Unable to check subscription access."));
      } finally {
        if (mounted.current && version === revision.current) setLoading(false);
      }
    })().finally(() => { if (refreshInFlight.current === pending) refreshInFlight.current = null; });
    refreshInFlight.current = pending;
    return pending;
  }, [beginVerification, applySubscription]);

  const dispose = useCallback(() => {
    mounted.current = false; revision.current++; refreshInFlight.current = null;
    verifier.current?.stop(); verifier.current = null;
  }, []);
  useEffect(() => {
    mounted.current = true;
    try {
      const raw = window.sessionStorage.getItem(storageKey);
      const pending = raw ? JSON.parse(raw) : null;
      if (pending && typeof pending.subscriptionId === "string" && ["growth", "pro"].includes(pending.plan) && Number.isFinite(pending.startedAt)) targetRef.current = pending;
    } catch { clearStored(); }
    const returnUrl = new URL(window.location.href);
    const returnedId = returnUrl.searchParams.get("subscription_id");
    const returnedPlan = returnUrl.searchParams.get("subscription_plan");
    if (returnedId?.startsWith("sub_") && (returnedPlan === "growth" || returnedPlan === "pro")) {
      if (!targetRef.current || targetRef.current.subscriptionId !== returnedId) rememberPayment({ subscriptionId: returnedId, plan: returnedPlan });
      returnUrl.searchParams.delete("subscription_id"); returnUrl.searchParams.delete("subscription_plan");
      window.history.replaceState({}, "", returnUrl.pathname + returnUrl.search + returnUrl.hash);
    }
    if (targetRef.current && !targetRef.current.paused) beginVerification();
    else {
      if (targetRef.current?.paused) { setVerification("review"); setVerificationMessage("This payment needs review. Refresh billing status to check again or contact support. Do not pay again."); }
      void refresh(true);
    }
    const focus = () => { if (document.visibilityState === "visible") void refresh(true); };
    const accessChanged = () => { void refresh(); };
    window.addEventListener("shopkit-access-changed", accessChanged);
    window.addEventListener("focus", focus);
    document.addEventListener("visibilitychange", focus);
    return () => {
      dispose();
      window.removeEventListener("shopkit-access-changed", accessChanged);
      window.removeEventListener("focus", focus);
      document.removeEventListener("visibilitychange", focus);
    };
  }, [storageKey, beginVerification, rememberPayment, clearStored, refresh, dispose]);
  useEffect(() => {
    const expiry = subscription?.status === "trialing" ? subscription.trialEndsAt : subscription?.currentPeriodEnd;
    if (!expiry || !subscription?.access.canUseWorkspace) return;
    const delay = new Date(expiry).getTime() - Date.now();
    if (!Number.isFinite(delay) || delay <= 0) return;
    const timer = window.setTimeout(() => { void refresh(true); }, Math.min(delay + 1000, 2147483647));
    return () => window.clearTimeout(timer);
  }, [subscription, refresh]);
  return <SubscriptionContext.Provider value={{ subscription, error, loading, checkedAt, verification, verificationMessage, refresh, rememberPayment, beginVerification, cancelVerification }}>{children}</SubscriptionContext.Provider>;
}
export function useSubscription() {
  const value = useContext(SubscriptionContext);
  if (!value) throw new Error("SubscriptionProvider is required.");
  return value;
}
