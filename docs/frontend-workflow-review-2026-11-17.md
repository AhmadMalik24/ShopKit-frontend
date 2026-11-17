# Frontend feature and workflow review — 17 November 2026

> Update: the operation-status and atomic private-draft APIs are now integrated. See [the current integration notes](reliability-frontend-integration.md). Earlier polling/sequential-save findings below describe the pre-integration implementation. Other backlog items remain open.

## Assessment and scope

The frontend has real authentication, catalog/order management, tenant settings, subscription checkout, backend-controlled feature access, invoice history and downloadable/shareable receipts. It is not feature-complete: some visible controls are placeholders, and several reliability bugs remain. The review covered all app routes, shared session/API/state utilities, billing components, builder, reports, existing tests and browser-audit evidence. This is a source review plus fresh automated checks; prior browser fixtures are identified separately below. No design or application behavior was changed for this report.

## Feature inventory

| Area | Current implementation | Limits |
|---|---|---|
| Login/signup/session | Backend register/login/me/logout; memory access token; cookie-backed refresh; failed final 401 signs out | Password recovery is not implemented in this frontend |
| Overview | Orders/products feed revenue, customers, charts, calendar and top products | Traffic/conversion metrics are unavailable; aggregates depend on full API datasets |
| Products | Fetch, search/filter, grid/table, create/edit name/description/category/price/availability | Upload, custom SKU, inventory quantity and deletion controls are not complete |
| Orders | Backend order list, search/status/date filters, detail/status update, CSV | Manual creation disabled; date-filter bug described below |
| Customers | Derived from orders, new/returning/VIP segments and CSV | Not an independent customer database; identity depends on order phone/name; profile mutations unavailable |
| Discounts | Original table/empty state | Creation/export unavailable; not a completed discount feature |
| Analytics | Paid revenue, previous-period comparisons, paid average order value, fulfillment, customer mix, CSV | Client-side calculations; no traffic attribution; catalog failure can silently remove product enrichment |
| Settings | Save tenant name, contact email/WhatsApp and brand colors | Several preferences, regional settings and uploads disabled |
| Domains | Read and submit tenant custom domain | Saving a domain is not proof of DNS/SSL readiness; disconnect UI absent |
| Store builder | Blocks, ordering, multiple pages, content/layout/style editing, responsive preview, sequential backend draft save | Undo/Redo inert; names not persisted; save is not atomic; preview does not demonstrate a complete public storefront checkout |
| Billing/access | Starter trial, Growth and Pro; embedded Stripe Payment Element; backend verification; explicit billing portal management | Webhook/reconciliation availability is essential; no terminal pending-payment recovery flow |
| Invoices | Authenticated paid subscription history, pagination, receipt details, PDF download/share | Generated receipt is rasterized and abbreviates long details; original itemized Stripe document available separately |
| Theme/navigation | Existing light/dark theme, responsive navigation and page error boundary | Three image-optimization lint warnings remain |

## Authentication and data workflow

1. Register/login submits credentials through the same-origin `/api/v1` proxy to the backend.
2. The access token stays in module memory. Requests include the token and browser cookies; simultaneous expired requests share one refresh operation.
3. The session provider loads the owner/tenant. Subscription state is fetched independently and determines route access.
4. Resource hooks fetch backend data with abort/version guards and request timeouts. Mutations save through the proxy and reload the relevant resource.
5. The proxy forwards authentication and refresh cookies, checks mutation origins, avoids caching and bounds upstream request duration. Backend authorization remains authoritative.

## Subscription workflow

Configured offer: Starter is a free 14-day trial with 25 products; Growth is $12/month with 250 products; Pro is $29/month with unlimited products and analytics. Actual access follows backend flags, not the displayed price, wallet balance or a client success message.

1. A purchase creates/resumes `/billing/checkout-session` with the selected plan and a retained idempotency key. Current/pending-plan clicks refresh status; managed subscriptions use the explicit management flow.
2. The returned invoice PaymentIntent client secret initializes Stripe Elements inside the themed dialog. Stripe handles card fields and required bank authentication.
3. Before confirmation, the frontend remembers the expected subscription ID and plan. Card data and client secrets are not persisted in the verification marker.
4. Successful, processing or ambiguous network outcomes start verification. A known payment rejection leaves the form available for retry.
5. Stripe delivers billing events to the backend; backend subscription processing must update the store's canonical status and access flags.
6. The frontend polls `/billing/subscription` every two seconds during the first 30 seconds, then every ten seconds. It requires the exact subscription ID, expected plan, active/trialing status and workspace access.
7. Only that matching backend response updates plan, limits and feature access together. Until then the previous displayed subscription remains. Reload/bank-return resumes verification.
8. Invoice history refreshes after subscription verification. Wallet payments are a separate system and do not grant subscription access.

## Invoice and receipt workflow

1. Billing requests `GET /billing/invoices`; pagination uses the backend cursor.
2. Backend ownership checks filter for this store's paid subscription invoices. Unpaid, unrelated order/wallet and other-tenant invoices are excluded.
3. Selecting a record fetches `GET /billing/invoices/:id` and opens the existing themed receipt dialog. Focus trapping, Escape, scroll lock and focus restoration are implemented.
4. A lazy-loaded PDF library generates a ShopKit receipt locally from authenticated invoice data. Download saves a PDF file; native Share uses the PDF when supported, otherwise a verified Stripe link/text; clipboard is the fallback.
5. This feature reads existing invoices and never initiates a charge. The downloaded receipt is not Stripe's original PDF and is not text-searchable. Use the hosted invoice/Manage billing for full accounting detail.

See `invoice-receipts.md` for the exact backend contract and implementation limitations.

## Confirmed bugs and required follow-up

Priorities below represent user impact, not security vulnerability ratings.

| Priority | Finding and source | Effect / reproduction | Recommended correction |
|---|---|---|---|
| P1 | Workspace gate checks any error before existing valid access: `src/components/dashboard/pro-access-gate.tsx:15`; provider retains snapshot at `subscription-provider.tsx:90` | After a successful subscription load, fail a focus/manual refresh: all gated routes show an error despite retaining the last known subscription | Define a bounded stale-access policy with backend enforcement; present a refresh error without discarding usable UI where that policy allows |
| P1 | Verification has no terminal-outcome/recovery branch: `src/lib/subscription-verification.ts:43` | A missing webhook, canceled/replaced subscription or stale marker never matches; polling continues and pending state can persist across reloads | Add authoritative backend payment-operation status/reconciliation, terminal failure handling and a deliberate safe recovery action; timeout alone must not grant access or trigger another charge |
| P2 | Order timestamps are formatted then reparsed: `src/app/dashboard/orders/page.tsx:19,84` | Non-US locale dates can be invalid or reversed; future orders satisfy the one-sided range test; the time anchor freezes when mounted | Retain original ISO timestamps, compare numeric dates with lower/upper bounds and refresh the clock when applying ranges |
| P2 | Builder element names are omitted from payload and hydration: `src/components/dashboard/store-builder.tsx:126,199` | Rename a block, save and reload: the inspector name returns to its type default | Persist a builder-name field and restore it with a backwards-compatible default |
| P2 | Builder Undo/Redo buttons have no handlers: `src/components/dashboard/store-builder.tsx:324` | Clicking either control has no effect | Implement draft history or explicitly disable/explain these controls |
| P2 | Builder saves one block at a time: `src/components/dashboard/store-builder.tsx:197` | Failure midway leaves mixed server state. If a create succeeds but its response is lost, the frontend cannot remember its new ID and retry may duplicate it | Prefer an atomic draft/batch endpoint with revision checks and stable operation IDs; retain unsaved drafts and expose partial failure clearly |
| P2 | Checkout storage calls are unguarded: `src/lib/billing.ts:87,90,99` | Browsers blocking sessionStorage throw before checkout/reset can proceed; other theme/verification storage paths already catch this | Provide a controlled in-memory operation-key fallback with explicit reload/retry behavior; preserve idempotency safety |
| P2 | Catalog loading/error is not exposed by report hook: `src/hooks/use-store-reports.ts:7` | `/orders` succeeds while `/products` fails: report looks successful but descriptions/images disappear without a retry state | Surface catalog readiness/error separately and retry both resources |
| P3 | Report/customer aggregation downloads full collections: `src/hooks/use-store-reports.ts:6`; customers page | Large datasets increase transfer and computation; future paginated API changes could silently truncate totals | Add backend aggregate endpoints or explicit complete pagination and dataset bounds |
| P3 | Receipt export is image-based and limited to first ten line descriptions: `src/lib/receipt-pdf.ts:52` | Text cannot be selected/searched; long invoices have abbreviated detail | Clearly retain receipt wording; use the original hosted invoice or add an authenticated full-document solution if required |

Builder retry/reload also rehydrates the whole draft from server data (`store-builder.tsx:120–141`), so recovery after a partial save needs care to avoid replacing remaining unsaved edits. Saving does not implement a transactional publish operation.

## Feature gaps versus defects

Discounts, customer editing, product image uploads/SKU/inventory controls, template selection, domain disconnection, notification/traffic data and disabled preferences require separate frontend/backend work. These should not be described as completed features. The builder's sample payment-provider logos are preview content, not proof that those provider integrations exist. Domain configuration needs an operational DNS/SSL verification workflow before it can claim readiness.

## Verification and release limits

Freshly rerun for this report:

- `npx tsc --noEmit`: passed.
- `npm run lint`: zero errors, three `no-img-element` warnings (products and expandable cards).
- `node --test tests/*.test.mjs`: all seven test files passed, zero failures.

Existing evidence from the preceding implementation audit:

- `artifacts/frontend-audit-browser.json` records successful dashboard smoke checks, auth validation, invoice download, simulated file sharing, clipboard fallback, mobile fit and zero runtime errors. It uses intercepted synthetic APIs, not the owner's authenticated browser or a real outbound share. It was inspected, not rerun during this report.
- The preceding backend invoice/OpenAPI run passed 12 cases; an existing $29 paid invoice was checked read-only. This report did not rerun backend tests or make a payment.
- Production build remains unvalidated: prior attempts failed on Google Fonts network access and a Tailwind/Turbopack worker-port restriction. Development rendering, typechecking and lint do not substitute for a production build.
- The preceding dependency audit reported four moderate advisories in the shadcn/ts-morph/minimatch toolchain and no high/critical advisories. This is a recorded snapshot, not a fresh registry audit; review dependency placement and fixes before release.
- Real-owner end-to-end purchase, bank authentication/3DS, webhook delivery, renewal/failure/cancellation and deployment-environment production build still need acceptance coverage. Current unit and fixture tests do not establish those outcomes.

Recommended order: address payment reconciliation and access-refresh behavior first, then date correctness and builder persistence/recovery, then finish exposed placeholder controls and validate a production deployment. Existing styling can be retained throughout.
