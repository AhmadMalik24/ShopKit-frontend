import { api } from "./api";

export type BillingAccess = {
  canUseWorkspace: boolean;
  canManageProducts: boolean;
  canManageOrders: boolean;
  canManageCustomers: boolean;
  canManageStoreSettings: boolean;
  canAcceptOrders: boolean;
  canUseCustomDomain: boolean;
  canUseAnalytics: boolean;
  canManageAccount: boolean;
};
export type Subscription = {
  plan: "starter" | "growth" | "pro";
  status: string;
  stripeCustomerId: string | null;
  stripeSubscriptionId: string | null;
  currentPeriodEnd: string | null;
  trialEndsAt: string | null;
  cancelAtPeriodEnd: boolean;
  access: BillingAccess;
  limits: { products: number | null };
};
export type BillingPlan = {
  id: "starter_trial" | "growth_monthly" | "pro_monthly";
  plan: string;
  name: string;
  amountCents: number;
  currency: string;
  interval: string | null;
  trialDays: number;
  available: boolean;
  limits: { products: number | null };
  features: { analytics: boolean; customDomain: boolean };
};

export function canVisit(pathname: string, access: BillingAccess): boolean {
  // Billing and account settings stay reachable after expiry.
  if (["/dashboard/billing", "/dashboard/settings"].includes(pathname))
    return true;
  if (!access.canUseWorkspace) return false;
  const feature: Record<string, keyof BillingAccess> = {
    "/dashboard/products": "canManageProducts",
    "/dashboard/orders": "canManageOrders",
    "/dashboard/customers": "canManageCustomers",
    "/dashboard/store": "canManageStoreSettings",
    "/dashboard/domains": "canUseCustomDomain",
    "/dashboard/analytics": "canUseAnalytics",
  };
  return feature[pathname] ? access[feature[pathname]] === true : true;
}

export type SubscriptionPayment = {
  operationId?: string;
  subscriptionId: string;
  clientSecret: string;
  amountCents: number;
  currency: string;
};
export type SubscriptionCheckoutResult = {
  operationId?: string;
  sessionId?: string;
  url?: string | null;
  status: string;
  expiresAt?: string;
  message?: string;
  subscriptionId?: string;
  clientSecret?: string | null;
  amountCents?: number;
  currency?: string;
  requiresPayment?: boolean;
  invoiceId?: string;
};

// Initial unpaid upgrades can retain the original Starter trial while their Stripe ID is persisted.
export function hasManagedSubscription(
  subscription:
    | Pick<Subscription, "plan" | "status" | "stripeSubscriptionId">
    | null
    | undefined,
): boolean {
  return (
    !!subscription?.stripeSubscriptionId &&
    subscription.plan !== "starter" &&
    !["incomplete", "incomplete_expired", "canceled"].includes(
      subscription.status,
    )
  );
}
// Clicking a pending/current plan checks status; it must never start another charge.
export function planSelectionAction(
  plan: BillingPlan,
  subscription: Subscription | null,
  verifying: boolean,
): "purchase" | "check" | "current" | "manage" | "unavailable" {
  if (verifying) return "check";
  if (!subscription) return "unavailable";
  if (
    plan.plan === subscription.plan &&
    ["active", "trialing"].includes(subscription.status) &&
    subscription.access.canUseWorkspace
  )
    return "current";
  if (plan.id === "starter_trial" || !plan.available) return "unavailable";
  return hasManagedSubscription(subscription) ? "manage" : "purchase";
}

export function invoiceAlreadyPaid(
  result: SubscriptionCheckoutResult,
): boolean {
  return (
    !!result.subscriptionId &&
    result.requiresPayment === false &&
    result.clientSecret == null &&
    ["active", "trialing"].includes(result.status) &&
    Number.isSafeInteger(result.amountCents) &&
    result.amountCents! >= 0 &&
    !!result.currency?.match(/^[a-z]{3}$/i)
  );
}

// A hosted Checkout URL or Checkout Session secret cannot initialize Elements.
export function subscriptionPayment(
  result: SubscriptionCheckoutResult,
): SubscriptionPayment {
  if (
    !result.subscriptionId ||
    !result.clientSecret?.startsWith("pi_") ||
    !result.clientSecret.includes("_secret_") ||
    !Number.isSafeInteger(result.amountCents) ||
    result.amountCents! <= 0 ||
    !result.currency?.match(/^[a-z]{3}$/i)
  ) {
    throw new Error(
      "On-page subscription payments are not available yet. Please contact support.",
    );
  }
  return {
    ...(result.operationId ? { operationId: result.operationId } : {}),
    subscriptionId: result.subscriptionId,
    clientSecret: result.clientSecret,
    amountCents: result.amountCents!,
    currency: result.currency,
  };
}

let checkoutScope = "anonymous";
const checkoutMemory = new Map<string, string>();
export function setCheckoutScope(
  identity: { user: { email: string }; tenant: { slug: string } | null } | null,
) {
  checkoutScope = identity
    ? `${identity.user.email}:${identity.tenant?.slug ?? ""}`
    : "anonymous";
}
const checkoutKey = (plan: string) =>
  `shopkit-billing-checkout:${checkoutScope}:${plan}`;
export async function startSubscription(
  plan: "growth_monthly" | "pro_monthly",
) {
  const storageKey = checkoutKey(plan);
  let key = checkoutMemory.get(storageKey);
  if (!key) {
    try {
      key = window.sessionStorage.getItem(storageKey) || undefined;
    } catch {
      /* Retain retries in this tab. */
    }
  }
  if (!key) key = crypto.randomUUID();
  checkoutMemory.set(storageKey, key);
  try {
    window.sessionStorage.setItem(storageKey, key);
  } catch {
    /* Reload recovery is unavailable; same-tab retries remain safe. */
  }
  return api<SubscriptionCheckoutResult>("/billing/checkout-session", {
    method: "POST",
    headers: { "Idempotency-Key": key },
    body: JSON.stringify({ plan }),
  });
}
export function resetCheckoutAttempt(plan: "growth_monthly" | "pro_monthly") {
  const key = checkoutKey(plan);
  checkoutMemory.delete(key);
  try {
    window.sessionStorage.removeItem(key);
  } catch {
    /* Storage may be blocked. */
  }
}

export function canRetainSubscription(
  value: Subscription | null,
  checkedAt: number,
  now: number,
): boolean {
  if (!value || !checkedAt || now - checkedAt > 5 * 60_000) return false;
  const expiry =
    value.status === "trialing" ? value.trialEndsAt : value.currentPeriodEnd;
  return (
    !expiry || (Number.isFinite(Date.parse(expiry)) && Date.parse(expiry) > now)
  );
}
export function billingRedirect(value: string) {
  const url = new URL(value);
  if (
    url.protocol !== "https:" ||
    !["checkout.stripe.com", "billing.stripe.com"].includes(url.hostname)
  ) {
    throw new Error(
      "The billing service returned an invalid destination. Please try again.",
    );
  }
  window.location.assign(url.href);
}
