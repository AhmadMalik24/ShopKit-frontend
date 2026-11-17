# Embedded subscription payments — implemented

> Update: the operation-status and atomic private-draft APIs are now integrated. See [the current integration notes](reliability-frontend-integration.md). Earlier polling/sequential-save findings below describe the pre-integration implementation. Other backlog items remain open.

The existing themed Elements/PaymentElement dialog now uses invoice-backed recurring subscriptions from the ShopKit backend. Plan purchases do not navigate to hosted Checkout. The explicit Manage billing control opens the Stripe portal for invoices, cards, plan changes/proration and cancellation.

## Contract

POST `/api/v1/billing/checkout-session`, with owner Bearer authentication, `Idempotency-Key`, and `{ "plan": "growth_monthly" }` or `pro_monthly`.

```json
{
  "success": true,
  "data": {
    "subscriptionId": "sub_example",
    "status": "incomplete",
    "clientSecret": "pi_example_secret_example",
    "amountCents": 1200,
    "currency": "usd",
    "invoiceId": "in_example",
    "requiresPayment": true,
    "idempotencyReplayed": false
  },
  "error": null
}
```

The backend selects the recurring Price and derives customer/tenant from current ownership. `amountCents` is invoice.amount_due, including adjustments. It creates default_incomplete subscriptions, saves the default payment method for renewals, and reads latest_invoice.confirmation_secret.client_secret using its pinned 2026-08-26.dahlia API. No standalone PaymentIntent is substituted for the invoice payment.

Customer/operation records commit before billable creation, and invoice/subscription bindings persist before returning the secret. Same/different retry keys resume the same pending invoice. Legacy hosted sessions are expired or reconciled first; racing completion adopts the existing subscription. Unknown legacy outcomes require operator reconciliation instead of risking duplicates.

## Frontend behavior

- Set NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY in frontend .env. Its value was verified against the backend publishable key. No secret/Price ID is needed in this frontend environment; unused legacy STRIPE_SECRET_KEY and STRIPE_PRO_PRICE_ID values were removed.
- `startSubscription` saves one operation key per plan in sessionStorage and retains it through retries/reloads.
- `subscriptionPayment` accepts only a valid invoice PaymentIntent secret and backend amount. The existing form confirms through `stripe.confirmPayment({ elements, redirect: 'if_required', confirmParams: { return_url: '<frontend>/dashboard/billing' } })`.
- A pending Stripe subscription ID does not force Manage billing: remaining Starter trials and incomplete subscriptions can reopen their payment form. Paid/trialing paid-plan or delinquent subscriptions use the explicit portal action.
- Zero-due/already-paid invoice responses (`requiresPayment: false`, clientSecret null) skip Elements and start the same backend verification loop. They never activate a plan locally.
- Backend error codes are preserved by ApiError. A known-ended operation offers the existing deliberate new-payment control; unknown/network outcomes keep the original key.
- Ordinary card payments stay in the dialog. Some methods/authentication can redirect. Return parameters are removed from the address bar before verification; refresh GET /billing/subscription after confirmation/return.
- Only backend access flags enable workspace/Pro. A pending upgrade can retain the original Starter trial while still granting no paid-plan access. Wallet funds remain separate.

## Historical checkout verification

11 frontend tests passed, including key retention, pending-vs-managed subscriptions, zero-due invoices, backend error codes and existing auth/proxy behavior. TypeScript no-emit check passed. Backend verification: 74 regression cases passed; real sandbox invoice secrets, same-invoice retries and safe hosted-to-Elements migration were verified. Audit subscriptions were cancelled without payment. Browser/3DS interaction remains a manual acceptance check in the themed dialog; no browser payment was claimed by the sandbox creation check.

Use Swagger on the backend at http://localhost:3000/api-docs/. Its subscription-billing guide documents migration, signatures, plan limits and reconciliation.

Reference: https://docs.stripe.com/billing/subscriptions/build-subscriptions?payment-ui=elements&api-integration=paymentintents

A real authenticated purchase/resume through this frontend's running /api/v1 proxy on port 3001 also passed. Backend invoice/secret bindings were reused and no local Pro access was granted before payment. The unpaid audit subscription was canceled. Adjusted invoice totals are displayed as due today, not incorrectly as the recurring monthly price. The explicit backend billing portal return targets this frontend at http://localhost:3001/dashboard/billing.

Current verification (17 November 2026): the Next/ESLint mismatch was fixed by matching eslint-config-next to Next 16.4.5. TypeScript and all seven current frontend test files pass; lint passes with zero errors and three image warnings. The counts and authenticated checkout checks above describe earlier verification, not a fresh end-to-end payment test. Production build remains unvalidated. See [the current frontend workflow review](frontend-workflow-review-2026-11-17.md) for remaining bugs and coverage limits.

## Automatic verification after payment

After Stripe reports `succeeded` or `processing`, or a confirmation response is lost, the frontend checks GET `/billing/subscription` every 2 seconds for the first 30 seconds. During that period it shows “Verifying your payment…”. If verification is still pending it changes to a wait message and checks every 10 seconds until confirmed. This is a loading timeout, not a payment failure or permission to submit another payment.

A verified result must have the purchased `stripeSubscriptionId`, the selected Growth/Pro plan, status `active` or `trialing`, and backend `access.canUseWorkspace`. The provider then replaces subscription status, limits and all feature flags together, stops polling, clears the pending marker, and shows success. Unverified responses and transient errors preserve the current displayed plan and access. Backend authorization continues to enforce every operation.

The pending subscription ID, plan and start time are scoped to the signed-in account in sessionStorage before confirming with Stripe. Reloads, page navigation and bank-authentication returns resume verification; return URLs carry only a nonsecret subscription ID and plan as a storage fallback. PaymentIntent client secrets and card details are not stored. Focus/manual refresh shares the same serialized check. Known rejected payments clear the marker and keep the form available; ambiguous network outcomes verify the existing purchase instead of inviting another charge. Timers and requests stop when the provider unmounts.

Regression tests cover delayed webhooks, mismatched subscription/plan, pending and inactive status, missing workspace access, transient backend failures, fast/background cadence, automatic success, request deduplication and aborting late responses. These tests do not create a real payment.

## Existing paid subscription recovery

A paid Stripe invoice can remain invisible to the frontend if its billing webhook never reaches the backend: repeated GET requests cannot themselves record a missing payment event. For the reported $29 payment, Stripe's active subscription and paid invoice were verified against the store/customer binding, and the genuine Stripe `invoice.paid` event was passed through the existing transactional billing handler. The backend then reported Pro/active, analytics enabled and unlimited products. No additional checkout or charge was created. Local Stripe webhook forwarding was restarted after checking its configured signing secrets matched.

Plan cards remain inspectable during verification. A pending card says “Check payment status” and performs a read-only subscription check; a verified current card says “Current plan · active” and also checks status. Neither action starts a checkout. Changes to an existing subscription still use the explicit Manage billing action.

Chrome screenshot regression uses isolated, intercepted API responses, with the confirmed Pro response copied from verified backend state. It tests pending-to-confirmed rendering and checks that card clicks issue no payment/mutation requests. It does not impersonate the owner's browser session. Backend invoice verification/reconciliation was tested separately against the real Stripe/API data.
