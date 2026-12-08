"use client";
import { errorMessage } from "@/lib/errors";

import { useCallback, useEffect, useState } from "react";
import {
  ArrowRight,
  Check,
  CreditCard,
  LoaderCircle,
  Zap,
  X,
} from "lucide-react";
import { useStoreResource } from "@/hooks/use-store-resource";
import { api, ApiError, money, type Product } from "@/lib/api";
import {
  billingRedirect,
  planSelectionAction,
  invoiceAlreadyPaid,
  resetCheckoutAttempt,
  startSubscription,
  subscriptionPayment,
  type SubscriptionPayment,
  type BillingPlan,
} from "@/lib/billing";
import { BillingInvoices } from "./billing-invoices";
import dynamic from "next/dynamic";

const ProCheckout = dynamic(() => import("./pro-checkout").then(module => module.ProCheckout), {
  loading: () => <p className="shopkit-payment-loading" role="status">Loading secure payment…</p>,
});
import { useSubscription } from "./subscription-provider";

type PaidPlan = "growth_monthly" | "pro_monthly";
const displayDate = (value: string) => new Date(value).toLocaleDateString();

export function BackendBilling() {
  const {
    subscription,
    error: subscriptionError,
    loading,
    refresh,
    verification,
    verificationMessage,
    beginVerification,
    rememberPayment,
    cancelVerification,
  } = useSubscription();
  const awaitingVerification =
    verification === "verifying" || verification === "pending";
  const catalog = useStoreResource<Product[]>("/products", []);
  const reloadCatalog = catalog.reload;
  const [payment, setPayment] = useState<SubscriptionPayment | null>(null);
  const [paymentPlan, setPaymentPlan] = useState<PaidPlan | null>(null);
  const [showPlans, setShowPlans] = useState(false);
  const [plans, setPlans] = useState<BillingPlan[]>([]);
  const [balance, setBalance] = useState<number | null>(null);
  const [plansError, setPlansError] = useState("");
  const [walletError, setWalletError] = useState("");
  const [actionError, setActionError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [expiredPlan, setExpiredPlan] = useState<PaidPlan | null>(null);
  const [plansLoading, setPlansLoading] = useState(true);

  const loadDetails = useCallback(async () => {
    setPlansLoading(true);
    const [catalog, wallet] = await Promise.allSettled([
      api<{ plans: BillingPlan[] }>("/billing/plans", {}, false),
      api<{ balanceCents: number }>("/stripe/wallet"),
    ]);
    if (catalog.status === "fulfilled") {
      setPlans(catalog.value.plans);
      setPlansError("");
    } else
      setPlansError(
        catalog.reason instanceof Error
          ? catalog.reason.message
          : "Unable to load plans.",
      );
    if (wallet.status === "fulfilled") {
      setBalance(wallet.value.balanceCents);
      setWalletError("");
    } else
      setWalletError(
        wallet.reason instanceof Error
          ? wallet.reason.message
          : "Unable to load wallet.",
      );
    setPlansLoading(false);
  }, []);

  useEffect(() => {
    // A bounded effect starts external billing requests and synchronizes their loading state.

    void Promise.resolve().then(loadDetails);
    const stripeReturn = new URL(window.location.href).searchParams.has("payment_intent_client_secret");
    void (stripeReturn
      ? import("./pro-checkout").then(module => module.verifyPaymentReturn())
      : Promise.resolve(null))
      .then((status) => {
        if (!status) return;
        if (["succeeded", "processing"].includes(status)) {
          setNotice("");
          beginVerification();
        } else {
          cancelVerification();
          setNotice(
            "Payment was not completed. Your current plan is unchanged.",
          );
        }
      })
      .catch(() =>
        setActionError(
          "Unable to check the payment result. Refresh your subscription before trying again.",
        ),
      );
    const params = new URL(window.location.href).searchParams;
    if (params.has("session_id") || params.get("checkout") === "success") {
      beginVerification();
    } else if (
      params.get("checkout") === "cancelled" ||
      params.get("checkout") === "canceled"
    ) {
      void Promise.resolve().then(() => setNotice(
        "Checkout was canceled. You can resume it by selecting the same plan.",
      ));
    }
  }, [loadDetails, refresh, beginVerification, cancelVerification]);

  useEffect(() => {
    if (verification === "confirmed") void reloadCatalog();
  }, [verification, reloadCatalog]);

  async function checkout(plan: PaidPlan) {
    if (busy) return;
    const selected = plans.find((item) => item.id === plan);
    const action = selected
      ? planSelectionAction(selected, subscription, awaitingVerification)
      : "unavailable";
    if (action === "check" || action === "current") {
      await refresh();
      if (action === "current")
        setNotice(
          "This is your current plan. Your subscription and features are up to date.",
        );
      return;
    }
    if (action !== "purchase") {
      setActionError(
        action === "manage"
          ? "Use Manage billing to change your existing subscription."
          : "This plan is currently unavailable.",
      );
      return;
    }
    setPaymentPlan(plan);
    setShowPlans(false);
    setPayment(null);
    setBusy(plan);
    setActionError("");
    setNotice("");
    setExpiredPlan(null);
    try {
      const result = await startSubscription(plan);
      if (result.status === "expired") {
        setExpiredPlan(plan);
        setActionError(
          "This checkout session has expired. Start a new checkout to continue.",
        );
      } else if (result.status === "complete" || invoiceAlreadyPaid(result)) {
        setPaymentPlan(null);
        setPayment(null);
        setNotice("");
        if (result.subscriptionId)
          beginVerification({
            operationId: result.operationId,
            subscriptionId: result.subscriptionId,
            plan: plan === "pro_monthly" ? "pro" : "growth",
          });
        else beginVerification();
      } else {
        setPayment(subscriptionPayment(result));
      }
    } catch (error) {
      if (
        error instanceof ApiError &&
        ["billing_operation_completed", "billing_checkout_expired"].includes(
          error.code || "",
        )
      )
        setExpiredPlan(plan);
      setActionError(
        errorMessage(error, "Unable to start checkout. Retry the same plan to resume this attempt."),
      );
    } finally {
      setBusy(null);
    }
  }

  async function portal() {
    if (busy) return;
    setBusy("portal");
    setActionError("");
    try {
      billingRedirect(
        (
          await api<{ url: string }>("/billing/portal-session", {
            method: "POST",
          })
        ).url,
      );
    } catch (error) {
      setActionError(
        errorMessage(error, "Unable to open billing management."),
      );
    } finally {
      setBusy(null);
    }
  }
  const currentPlan = plans.find((plan) => plan.plan === subscription?.plan);
  const limit = subscription?.limits.products;
  const used = catalog.data.length;
  return (
    <>
      <div className="billing-page-intro">
        <p>Review your subscription, usage, invoices, and payment details.</p>
        <span className="billing-secure">
          <CreditCard size={13} /> Secure billing
        </span>
      </div>
      {(subscriptionError || plansError || actionError) && (
        <p className="auth-error" role="alert">
          {subscriptionError || plansError || actionError}
        </p>
      )}
      {verification !== "idle" && (
        <p className="shopkit-payment-notice" role="status" aria-live="polite">
          {verification === "unsuccessful" || verification === "review" ? (
            verificationMessage
          ) : verification === "verifying" ? (
            <>
              <LoaderCircle size={15} className="shopkit-payment-spinner" />{" "}
              Verifying your payment… Your current plan stays unchanged until
              verification completes.
            </>
          ) : verification === "pending" ? (
            <>
              Please wait until your payment is verified. Your current plan is
              unchanged; your status and features will update automatically.
              Please do not pay again.
            </>
          ) : (
            <>
              <Check size={15} /> Payment verified successfully. Your plan and
              features have been updated.
            </>
          )}
        </p>
      )}
      {notice && !awaitingVerification && verification !== "confirmed" && (
        <p className="shopkit-payment-notice" role="status">
          {notice}
        </p>
      )}
      {expiredPlan && (
        <button
          type="button"
          className="billing-outline-button"
          disabled={!!busy}
          onClick={() => {
            resetCheckoutAttempt(expiredPlan);
            void checkout(expiredPlan);
          }}
        >
          Start a new checkout
        </button>
      )}
      <section className="billing-hero-card">
        <div className="billing-hero-glow" />
        <div className="billing-hero-content">
          <span className="billing-label">Current plan</span>
          <div className="billing-plan-title-row">
            <div className="billing-plan-icon">
              <Zap size={21} />
            </div>
            <div>
              <h2>
                {currentPlan?.name ||
                  (loading ? "Loading…" : subscription?.plan || "Your plan")}
              </h2>
              <p>
                {subscription?.access.canUseWorkspace
                  ? "Everything you need to grow your business."
                  : "Choose a plan to continue growing your business."}
              </p>
            </div>
          </div>
          <div className="billing-price">
            <strong>
              {currentPlan ? money(currentPlan.amountCents / 100) : "—"}
            </strong>
            <span>
              {currentPlan?.interval
                ? "/ month · billed monthly"
                : "14-day trial"}
            </span>
          </div>
          <button
            type="button"
            className="add-product-button"
            disabled={loading || plansLoading || !!busy}
            onClick={() => setShowPlans(true)}
          >
            View plans <ArrowRight size={15} />
          </button>
        </div>
        <div className="billing-hero-orbit">
          <div className="billing-orbit-ring ring-a" />
          <div className="billing-orbit-ring ring-b" />
          <div className="billing-orbit-core">
            <Zap size={28} />
          </div>
        </div>
        <div className="billing-hero-footer">
          <span>
            <i />{" "}
            {subscription?.status.replaceAll("_", " ") ||
              "Checking subscription"}
          </span>
          <strong>
            {subscription?.status === "trialing" && subscription.trialEndsAt
              ? `Trial ends: ${displayDate(subscription.trialEndsAt)}`
              : subscription?.currentPeriodEnd
                ? `${subscription.cancelAtPeriodEnd ? "Access ends" : "Billing period ends"}: ${displayDate(subscription.currentPeriodEnd)}`
                : "Manage your plan below"}
          </strong>
        </div>
      </section>
      <section className="billing-usage-panel">
        <div className="billing-section-heading">
          <div>
            <h2>Usage this month</h2>
            <p>Stay on top of your plan limits.</p>
          </div>
          <button
            type="button"
            className="billing-outline-button"
            disabled={loading || plansLoading || !!busy}
            onClick={() => {
              void refresh();
              void loadDetails();
              void catalog.reload();
            }}
          >
            Refresh subscription
          </button>
        </div>
        <div className="billing-usage-grid">
          <div className="billing-usage-card">
            <div>
              <strong>Products</strong>
              <span>
                {catalog.error
                  ? "Unavailable"
                  : `${used} / ${limit === null ? "Unlimited" : (limit ?? "—")}`}
              </span>
            </div>
            <div className="billing-progress">
              <i
                className="purple"
                style={{
                  width: `${limit ? Math.min(100, (used / limit) * 100) : 4}%`,
                }}
              />
            </div>
            <small>
              {limit
                ? `${Math.round((used / limit) * 100)}% used`
                : "Your product catalog"}
            </small>
          </div>
          <div className="billing-usage-card">
            <div>
              <strong>Workspace</strong>
              <span>
                {subscription?.access.canUseWorkspace
                  ? "Available"
                  : "Restricted"}
              </span>
            </div>
            <div className="billing-progress">
              <i
                className="cyan"
                style={{
                  width: subscription?.access.canUseWorkspace ? "100%" : "0%",
                }}
              />
            </div>
            <small>
              {subscription?.access.canUseAnalytics
                ? "Analytics included"
                : "Products, orders and customers"}
            </small>
          </div>
          <div className="billing-usage-card">
            <div>
              <strong>Store wallet</strong>
              <span>
                {balance === null ? "Unavailable" : money(balance / 100)}
              </span>
            </div>
            <div className="billing-progress">
              <i className="yellow" style={{ width: "100%" }} />
            </div>
            <small>Separate from your subscription</small>
          </div>
        </div>
        {walletError && (
          <p className="auth-error" role="alert">
            {walletError}
          </p>
        )}
      </section>
      <section className="billing-bottom-grid">
        <BillingInvoices
          refreshKey={`${subscription?.stripeSubscriptionId || "none"}:${verification}`}
        />
        <article className="billing-payment-panel">
          <div className="billing-section-heading">
            <div>
              <h2>Payment method</h2>
              <p>Managed securely by Stripe</p>
            </div>
          </div>
          <div className="billing-card-visual">
            <div className="billing-card-shine" />
            <span>STRIPE</span>
            <strong>Secure billing</strong>
            <small>Your card details stay with Stripe</small>
          </div>
          <button
            type="button"
            className="billing-manage-button"
            disabled={!!busy || !subscription?.stripeCustomerId}
            onClick={() => void portal()}
          >
            {busy === "portal" ? "Opening…" : "Manage payment method"}{" "}
            <ArrowRight size={14} />
          </button>
        </article>
      </section>
      {paymentPlan && (
        <div
          className="product-modal-layer"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !busy) {
              setPaymentPlan(null);
              setPayment(null);
            }
          }}
        >
          <section
            className="billing-plan-modal billing-payment-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="subscription-payment-title"
          >
            <button
              type="button"
              className="modal-close-button"
              disabled={!!busy}
              onClick={() => {
                setPaymentPlan(null);
                setPayment(null);
              }}
              aria-label="Close payment dialog"
            >
              <X size={18} />
            </button>
            <div className="billing-modal-icon">
              <CreditCard size={22} />
            </div>
            <h2 id="subscription-payment-title">Upgrade your workspace</h2>
            <p>Complete your subscription securely here.</p>
            {payment ? (
              <ProCheckout
                payment={payment}
                plan={paymentPlan === "pro_monthly" ? "pro" : "growth"}
                planName={
                  plans.find((plan) => plan.id === paymentPlan)?.name ||
                  "Your plan"
                }
                onProcessing={(value) => {
                  setBusy(value ? "payment" : null);
                  if (value)
                    rememberPayment({
                      operationId: payment.operationId,
                      subscriptionId: payment.subscriptionId,
                      plan: paymentPlan === "pro_monthly" ? "pro" : "growth",
                    });
                }}
                onRejected={cancelVerification}
                onComplete={() => {
                  beginVerification({
                    operationId: payment.operationId,
                    subscriptionId: payment.subscriptionId,
                    plan: paymentPlan === "pro_monthly" ? "pro" : "growth",
                  });
                  setPaymentPlan(null);
                  setPayment(null);
                  setNotice("");
                }}
              />
            ) : busy ? (
              <p className="shopkit-payment-loading" role="status">
                Preparing secure payment…
              </p>
            ) : (
              <>
                <p className="auth-error" role="alert">
                  {actionError || notice}
                </p>
                <button
                  type="button"
                  className="billing-outline-button"
                  onClick={() => {
                    if (expiredPlan) resetCheckoutAttempt(expiredPlan);
                    void checkout(paymentPlan);
                  }}
                >
                  {expiredPlan ? "Start a new payment" : "Retry payment"}
                </button>
              </>
            )}
          </section>
        </div>
      )}
      {showPlans && (
        <div
          className="product-modal-layer"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !busy)
              setShowPlans(false);
          }}
        >
          <section
            className="billing-plan-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="billing-plan-title"
          >
            <button
              type="button"
              className="modal-close-button"
              disabled={!!busy}
              onClick={() => setShowPlans(false)}
              aria-label="Close plan selector"
            >
              <X size={18} />
            </button>
            <span className="dashboard-eyebrow">
              <i /> Flexible growth
            </span>
            <h2 id="billing-plan-title">Choose the right plan</h2>
            <p>Upgrade when your store is ready for its next stage.</p>
            {actionError && (
              <p className="auth-error" role="alert">
                {actionError}
              </p>
            )}
            <div className="billing-plan-options">
              {plans.map((plan, index) => {
                const action = planSelectionAction(
                  plan,
                  subscription,
                  awaitingVerification,
                );
                const label =
                  action === "check"
                    ? "Check payment status"
                    : action === "current"
                      ? `Current plan · ${subscription?.status}`
                      : action === "manage"
                        ? "Change in Manage billing"
                        : action === "unavailable"
                          ? "Currently unavailable"
                          : "Monthly subscription";
                return (
                  <button
                    type="button"
                    className={`billing-plan-option ${["cyan", "purple", "yellow"][index % 3]}`}
                    key={plan.id}
                    disabled={!!busy || action === "unavailable"}
                    aria-label={`${plan.name}: ${label}`}
                    onClick={() => {
                      if (action === "check" || action === "current") {
                        void refresh();
                        return;
                      }
                      if (action === "manage") {
                        setActionError(
                          "Use Manage billing to change your existing subscription.",
                        );
                        return;
                      }
                      void checkout(plan.id as PaidPlan);
                    }}
                  >
                    <div>
                      <strong>{plan.name}</strong>
                      <small>
                        {plan.id === "starter_trial" &&
                        action !== "check" &&
                        action !== "current"
                          ? `${plan.trialDays}-day trial`
                          : label}
                      </small>
                    </div>
                    <b>
                      {money(plan.amountCents / 100)}
                      <em>{plan.interval ? "/mo" : " / trial"}</em>
                    </b>
                    <span>
                      {plan.limits.products === null
                        ? "Unlimited products"
                        : `${plan.limits.products} products`}{" "}
                      ·{" "}
                      {plan.features.analytics
                        ? "Analytics included"
                        : plan.features.customDomain
                          ? "Custom domains"
                          : "Workspace access"}
                      {busy === plan.id && " · Opening…"}
                    </span>
                  </button>
                );
              })}
            </div>
            {subscription?.stripeCustomerId && (
              <button
                className="add-product-button"
                disabled={!!busy}
                onClick={() => void portal()}
              >
                Manage billing <ArrowRight size={15} />
              </button>
            )}
            {expiredPlan && (
              <button
                type="button"
                disabled={!!busy}
                onClick={() => {
                  resetCheckoutAttempt(expiredPlan);
                  void checkout(expiredPlan);
                }}
              >
                Start a new checkout
              </button>
            )}
          </section>
        </div>
      )}
    </>
  );
}
