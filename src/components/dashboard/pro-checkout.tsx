"use client";

import { useMemo, useState, type FormEvent } from "react";
import {
  Elements,
  PaymentElement,
  useElements,
  useStripe,
} from "@stripe/react-stripe-js";
import { loadStripe, type Appearance } from "@stripe/stripe-js";
import {
  AlertCircle,
  ArrowRight,
  LoaderCircle,
  LockKeyhole,
  ShieldCheck,
} from "lucide-react";
import type { SubscriptionPayment } from "@/lib/billing";
import { useDashboardTheme } from "@/components/dashboard/dashboard-theme";

const publishableKey = process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY;
const stripePromise = publishableKey ? loadStripe(publishableKey) : null;

type Payment = SubscriptionPayment;

function PaymentForm({
  payment,
  planName,
  plan,
  onComplete,
  onProcessing,
  onRejected,
}: {
  payment: Payment;
  planName: string;
  plan: "growth" | "pro";
  onComplete: () => void;
  onProcessing: (value: boolean) => void;
  onRejected: () => void;
}) {
  const stripe = useStripe();
  const elements = useElements();
  const [ready, setReady] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const price = new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: payment.currency,
  }).format(payment.amountCents / 100);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!stripe || !elements || !ready || submitting) return;
    setSubmitting(true);
    onProcessing(true);
    setError("");
    setNotice("");
    try {
      const result = await stripe.confirmPayment({
        elements,
        confirmParams: {
          return_url: `${window.location.origin}/dashboard/billing?subscription_id=${encodeURIComponent(payment.subscriptionId)}&subscription_plan=${plan}`,
        },
        redirect: "if_required",
      });
      if (result.error) {
        if (["api_connection_error", "api_error"].includes(result.error.type)) {
          setNotice("Checking payment verification. Please do not pay again.");
          onComplete();
        } else {
          onRejected();
          setError(result.error.message ?? "Payment failed. Please try again.");
        }
      } else if (
        ["succeeded", "processing"].includes(result.paymentIntent.status)
      ) {
        setNotice("Checking payment verification…");
        onComplete();
      } else {
        onRejected();
        setError(
          "Payment was not completed. Please complete any required authentication and try again.",
        );
      }
    } catch {
      // The confirmation response may have been lost after the charge succeeded.
      // Verify the existing subscription before allowing another payment attempt.
      setNotice("Checking payment verification. Please do not pay again.");
      onComplete();
    } finally {
      setSubmitting(false);
      onProcessing(false);
    }
  }

  return (
    <form className="shopkit-payment-form" onSubmit={submit}>
      <div className="shopkit-payment-summary">
        <div>
          <span>WORKSPACE UPGRADE</span>
          <strong>ShopKit {planName}</strong>
          <small>Monthly subscription · renews automatically</small>
        </div>
        <b>
          {price}
          <small>Due today · {payment.currency.toUpperCase()}</small>
        </b>
      </div>
      <div className="shopkit-payment-heading">
        <strong>Payment details</strong>
        <span>Encrypted &amp; secure</span>
      </div>
      {!ready && (
        <div className="shopkit-payment-loading" role="status">
          <LoaderCircle size={18} /> Loading payment methods…
        </div>
      )}
      <PaymentElement
        options={{ layout: "tabs" }}
        onReady={() => setReady(true)}
        onLoadError={() =>
          setError(
            "Payment methods could not load. Close checkout and try again.",
          )
        }
      />
      {error && (
        <p className="shopkit-payment-error" role="alert">
          <AlertCircle size={16} />
          {error}
        </p>
      )}
      {notice && (
        <p className="shopkit-payment-notice" role="status">
          {notice}
        </p>
      )}
      <button
        className="shopkit-payment-submit"
        type="submit"
        disabled={!stripe || !elements || !ready || submitting || !!notice}
      >
        {submitting ? (
          <>
            <LoaderCircle size={16} className="shopkit-payment-spinner" />{" "}
            Processing payment…
          </>
        ) : (
          <>
            <LockKeyhole size={15} /> Pay {price} and subscribe
            <ArrowRight size={16} />
          </>
        )}
      </button>
      <p className="shopkit-payment-security">
        <ShieldCheck size={15} /> Secure payment by Stripe. Your card details
        stay private.
      </p>
    </form>
  );
}

export async function verifyPaymentReturn() {
  const url = new URL(window.location.href);
  const secret = url.searchParams.get("payment_intent_client_secret");
  if (!secret) return null;
  url.searchParams.delete("payment_intent_client_secret");
  url.searchParams.delete("payment_intent");
  url.searchParams.delete("redirect_status");
  window.history.replaceState({}, "", url.pathname + url.search + url.hash);
  const stripe = await stripePromise;
  if (!stripe) throw new Error("Payments unavailable");
  const result = await stripe.retrievePaymentIntent(secret);
  if (result.error || !result.paymentIntent)
    throw new Error("Unable to verify payment");
  return result.paymentIntent.status;
}

export function ProCheckout({
  payment,
  planName,
  plan,
  onComplete,
  onProcessing,
  onRejected,
}: {
  payment: Payment;
  planName: string;
  plan: "growth" | "pro";
  onComplete: () => void;
  onProcessing: (value: boolean) => void;
  onRejected: () => void;
}) {
  const { theme } = useDashboardTheme();
  const appearance = useMemo<Appearance>(() => {
    const dark = theme === "dark";
    return {
      theme: dark ? "night" : "stripe",
      variables: {
        colorPrimary: dark ? "#34d399" : "#0f766e",
        colorBackground: dark ? "#1a201d" : "#f4f8f8",
        colorText: dark ? "#f3f7f4" : "#102a43",
        colorTextSecondary: dark ? "#9aa9a0" : "#607789",
        colorDanger: dark ? "#fda4af" : "#be123c",
        fontFamily: "Arial, sans-serif",
        fontSizeBase: "16px",
        spacingUnit: "4px",
        borderRadius: "9px",
      },
      rules: {
        ".Input": {
          border: `1px solid ${dark ? "#35423b" : "#d8e5e5"}`,
          boxShadow: "none",
          padding: "12px",
        },
        ".Input:focus": {
          borderColor: dark ? "#34d399" : "#0f766e",
          boxShadow: `0 0 0 3px ${dark ? "#203a2e" : "#e6f4f2"}`,
        },
        ".Label": { fontSize: "12px", fontWeight: "600", marginBottom: "8px" },
        ".Tab": {
          border: `1px solid ${dark ? "#35423b" : "#d8e5e5"}`,
          boxShadow: "none",
        },
        ".Tab--selected": {
          borderColor: dark ? "#34d399" : "#0f766e",
          backgroundColor: dark ? "#203a2e" : "#e6f4f2",
        },
      },
    };
  }, [theme]);

  return (
    <div className="shopkit-payment-shell">
      {!publishableKey ? (
        <p className="shopkit-payment-error" role="alert">
          <AlertCircle size={16} /> Payments are currently unavailable. Please
          contact support.
        </p>
      ) : (
        <Elements
          key={payment.clientSecret}
          stripe={stripePromise}
          options={{ clientSecret: payment.clientSecret, appearance }}
        >
          <PaymentForm
            payment={payment}
            planName={planName}
            plan={plan}
            onComplete={onComplete}
            onProcessing={onProcessing}
            onRejected={onRejected}
          />
        </Elements>
      )}
    </div>
  );
}
