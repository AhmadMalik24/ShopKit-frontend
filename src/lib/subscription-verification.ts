import type { Subscription } from "./billing";

export type PendingSubscriptionPayment = {
  operationId?: string;
  subscriptionId: string;
  plan: "growth" | "pro";
  startedAt: number;
  paused?: boolean;
  nextCheckAt?: number;
};
export type VerificationPhase = "idle" | "verifying" | "pending" | "confirmed" | "unsuccessful" | "review";
export type BillingOperation = {
  operationId: string; subscriptionId: string | null;
  outcome: "pending" | "completed" | "unsuccessful";
  reason: string; terminal: boolean; canRetryPayment: boolean;
  manualReviewRequired?: boolean; subscription: Subscription;
  pollAfterSeconds?: number; nextCheckAt?: string | null;
};
export const FAST_VERIFICATION_WINDOW = 30_000;

export function subscriptionIsVerified(value: Subscription, pending: PendingSubscriptionPayment): boolean {
  return value.stripeSubscriptionId === pending.subscriptionId
    && value.plan === pending.plan
    && ["active", "trialing"].includes(value.status)
    && value.access.canUseWorkspace === true;
}

// Serialized polling shared by payment completion, authentication returns and focus.
// No client payment result can grant access; only the authenticated backend can.
export function createSubscriptionVerifier(pending: PendingSubscriptionPayment, options: {
  read: (signal: AbortSignal) => Promise<BillingOperation>;
  onLookupError: () => void;
  onStopped: (operation: BillingOperation, phase: "unsuccessful" | "review") => void;
  onConfirmed: (value: Subscription) => void;
  onWaiting: (value: Subscription | null, phase: "verifying" | "pending") => void;
  now?: () => number;
  schedule?: (callback: () => void, delay: number) => ReturnType<typeof setTimeout>;
  cancel?: (timer: ReturnType<typeof setTimeout>) => void;
}) {
  const now = options.now ?? Date.now;
  const schedule = options.schedule ?? setTimeout;
  const cancel = options.cancel ?? clearTimeout;
  const abort = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let stopped = false;
  let nextAllowed = pending.nextCheckAt ?? 0;
  let attempts = 0;
  let inFlight: Promise<void> | null = null;
  const phase = () => now() - pending.startedAt < FAST_VERIFICATION_WINDOW ? "verifying" as const : "pending" as const;
  function stop() {
    stopped = true;
    abort.abort();
    if (timer !== undefined) cancel(timer);
  }
  function check(): Promise<void> {
    if (stopped) return Promise.resolve();
    if (inFlight) return inFlight;
    if (now() < nextAllowed) {
      if (timer === undefined) timer = schedule(() => { timer = undefined; void check(); }, nextAllowed - now());
      return Promise.resolve();
    }
    if (timer !== undefined) { cancel(timer); timer = undefined; }
    options.onWaiting(null, phase());
    inFlight = (async () => {
      try {
        const operation = await options.read(abort.signal);
        const value = operation.subscription;
        const delay = Math.max(0, (operation.pollAfterSeconds ?? 0) * 1000, Date.parse(operation.nextCheckAt ?? "") - now() || 0);
        nextAllowed = now() + Math.max(delay, [2000, 5000, 10000, 15000, 30000][Math.min(attempts++, 4)]);
        if (stopped) return;
        if (operation.outcome === "unsuccessful" || operation.manualReviewRequired) {
          stop();
          options.onStopped(operation, operation.outcome === "unsuccessful" ? "unsuccessful" : "review");
        } else if (operation.outcome === "completed" && subscriptionIsVerified(value, pending)) {
          stop();
          options.onConfirmed(value);
        } else options.onWaiting(value, phase());
      } catch (error) {
        const status = typeof error === "object" && error && "status" in error ? Number(error.status) : 0;
        if ([400, 401, 403, 404, 410].includes(status)) {
          if (!stopped) { stop(); options.onLookupError(); }
          return;
        }
        const retry = typeof error === "object" && error && "retryAfterSeconds" in error ? Number(error.retryAfterSeconds) * 1000 : 0;
        nextAllowed = now() + Math.max(retry || 0, [2000, 5000, 10000, 15000, 30000][Math.min(attempts++, 4)]);
        // Network errors and delayed webhooks retain the existing plan and retry.
        if (!stopped) options.onWaiting(null, phase());
      } finally {
        inFlight = null;
        if (!stopped) timer = schedule(() => { void check(); }, Math.max(0, nextAllowed - now()));
      }
    })();
    return inFlight;
  }
  return { check, stop };
}
