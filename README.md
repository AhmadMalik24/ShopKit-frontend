# ShopKit frontend

This Next.js frontend connects to the backend documented at `http://localhost:3000/api-docs/`.

## Run locally

Keep your backend running on port 3000. Add this server-only variable to `.env`:

```dotenv
BACKEND_API_URL=http://localhost:3000
NEXT_PUBLIC_APP_URL=http://localhost:3001
```

Then start the frontend:

```sh
npm install
npm run dev -- --port 3001
```

Open `http://localhost:3001` and sign in with an existing backend store-owner account, or register a new store. Demo credentials no longer bypass authentication. Set the backend's `FRONTEND_URL` to the frontend origin for backend-generated redirects. In production, configure `BACKEND_API_URL` to the backend origin and serve the frontend over HTTPS.

The frontend proxies `/api/v1/*` through Next.js to the backend, forwarding authorization and the HttpOnly refresh cookie. Access tokens stay in memory, and expired sessions refresh once before retrying. The proxy preserves the backend's `/api/v1/auth` cookie path. Avoid using the same origin/port for both servers.

The dashboard retains its original layouts, cards, charts, tables and dialogs; API responses populate those components.

## Connected screens

- Login, registration (including store name), session restoration, and logout.
- Product listing, creation, editing and availability, with existing product images rendered from backend URLs.
- Orders with items, payment status, and persisted fulfillment status updates. The list requests five orders at a time using backend limit/offset pagination, with scroll loading, a manual load-more button, and retry support. Counters, search, filters, and CSV exports on this page apply to loaded orders; overview and analytics use backend dashboard aggregates, while customer summaries still use complete order history. Status updates reset pagination and invalidate report caches.
- Overview and analytics use `/dashboard/summary` with explicit range and browser time zone. Backend aggregates provide totals, charts, rankings, and daily calendar figures without downloading orders or the product catalog. Calendar navigation requests the displayed month. Product/order changes invalidate account-scoped summary caches.
- Customer summaries derived from orders and grouped by phone, since there is no customer-directory endpoint.
- Store settings, custom-domain connection, and the original visual store builder backed by saved blocks.
- Sidebar/account identity and backend feature access from `/billing/subscription`: Starter trials and Growth can use their included features; Pro includes analytics.
- Live Starter/Growth/Pro pricing and product limits from `/billing/plans`. Product creation is disabled at the returned limit while existing products remain editable.
- The original themed Stripe Payment Element inside the billing dialog, with per-plan operation keys retained for retries. The backend returns the subscription invoice client secret described in [the Payment Element contract](docs/subscription-payment-element.md). Hosted-URL responses are rejected without navigating away.
- Stripe customer portal through `/billing/portal-session` for plan changes, invoices, payment methods and cancellation.
- Wallet status displayed separately, converting USD cents to dollars.
- Real paid subscription invoices, clickable themed receipts, PDF receipt download, native sharing and clipboard fallback. Invoice history reloads after subscription verification.

The backend does not expose stock quantities, customer-profile mutations, discounts, notifications. Those operations are not simulated by the connected screens. Domain saves do not establish DNS verification. Revenue is the sum of orders marked paid, rather than a settlement or net-profit report.

## Subscription billing

The backend owns recurring prices, subscription creation, invoice PaymentIntents, portal URLs, webhook processing and access decisions. Configure its Growth/Pro recurring prices and billing webhook secret according to its documentation. Configure backend success/cancel/portal return URLs to this frontend on port 3001 locally.

The frontend never activates a plan from a return URL or client-side payment result. Login and `/auth/me` already return canonical subscription flags, which initialize access without a second blocking billing request. Ordinary subscription checks reuse that snapshot for 60 seconds and refresh in the background when stale; simultaneous checks share a request. Explicit refresh, permission rejection, known expiry and pending-payment verification can bypass normal freshness checks. Payment operations use `/billing/operations/{id}` with backend backoff and explicit completed/unsuccessful/review outcomes. Billing and account settings remain reachable after workspace expiry.

Access tokens stay in memory and refresh cookies remain HttpOnly. On a reload, the API client obtains a token before requesting identity, avoiding a predictable failed request. Login seeds the shared identity directly. Orders, products and other authenticated resources use an account-scoped SWR memory cache with 60-second freshness, shared requests and background stale-data refresh. Explicit mutation reloads update the shared cache immediately. Editable drafts are protected from automatic background replacement, and unsaved settings are preserved during revalidation. Logout/account changes discard the private cache; tokens and private API datasets are not persisted in browser storage. Pending-payment identifiers remain separately stored so verification can resume.

Wallet funds are separate from subscriptions. The legacy frontend `/api/stripe/create-payment-intent` and `/api/stripe/create-checkout-session` routes now return 410, preventing the former $20 one-time payment from being used as a subscription purchase. This flow requires only NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY in the frontend, with Stripe secret keys held by the backend.

## Validation

```sh
npx next typegen
npx tsc --noEmit
npm run lint
```

TypeScript checks and ESLint validate the current source. ESLint matches Next.js 16.4.5; three existing remote-image optimization warnings remain.

Temporary regression files, browser audit scripts and captured artifacts have been removed after verification. Historical audit documents record earlier validation and may refer to those removed files.

See [invoice receipts](docs/invoice-receipts.md) for the invoice data and download contract.
