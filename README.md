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
- Orders with items, payment status, and persisted fulfillment status updates.
- Overview and analytics calculated from paid orders; period selection filters the figures.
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

The frontend never activates a plan from a return URL or client-side payment result. Returning from payment authentication reloads `/billing/subscription`; After confirmation, subscription checks run every 2 seconds for 30 seconds, then every 10 seconds while pending. The current plan and features remain unchanged until the backend verifies the purchased subscription ID and plan. A success message and updated access appear automatically; temporary network errors continue background checks. Only the pending subscription ID/plan/time are stored per account in sessionStorage so reloads and authentication returns resume checks; card data and payment client secrets are not stored. Access also refreshes on browser focus and at the known subscription/trial expiry. Billing and account settings remain reachable when workspace access expires. Backend authorization and product-limit enforcement remain authoritative.

Wallet funds are separate from subscriptions. The legacy frontend `/api/stripe/create-payment-intent` and `/api/stripe/create-checkout-session` routes now return 410, preventing the former $20 one-time payment from being used as a subscription purchase. This flow requires only NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY in the frontend, with Stripe secret keys held by the backend.

## Validation

```sh
node --test tests/*.test.mjs
npx next typegen
npx tsc --noEmit
npm run lint
```

The checks cover auth/proxy behavior, subscription verification, invoice receipts, currency formatting, safe CSV exports, product-price validation and report date boundaries. ESLint now matches Next.js 16.4.5 and runs successfully (three existing remote-image optimization warnings remain).

For a repeatable visual audit, start an isolated Chrome instance with remote debugging on port 9223, keep this frontend running on port 3001, then run `node scripts/frontend-audit.mjs`. It intercepts account/billing API responses using synthetic fixtures and never creates a real account or payment. Screenshots and JSON results are saved under `artifacts/`.

See [the frontend audit](docs/frontend-audit-2026-11-17.md) for findings, remaining limitations and validation scope, and [invoice receipts](docs/invoice-receipts.md) for the data/download contract.
