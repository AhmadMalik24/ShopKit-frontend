# Frontend audit — 17 November 2026

Scope: Next.js frontend `/home/ahmadmalik/shopkit`, its authentication/API layer, subscription/payment lifecycle, all nine dashboard views, browser storage, editable forms, report calculations, keyboard/modal behavior, dependencies and the invoice/receipt integration. Backend changes were limited to the owner-authenticated invoice list/detail service and its documented contract. No payment, account or new invoice was created during this audit.

## Confirmed issues fixed

| Area | Finding | Result |
|---|---|---|
| Invoices | The table was a portal-only placeholder with no actual records or receipt dialog | Real paid subscription history, pagination, selectable receipts, PDF download and sharing |
| Receipt mobile layout | A fixed modal nested under animated dashboard cards was constrained to the card rather than the viewport | Portal to the existing theme root; viewport bounds checked at 390 × 844 |
| Receipt accessibility | Missing focus management could let keyboard focus escape the overlay | Focus trap, Escape, scroll lock and opener-focus restoration |
| PDF/share | Immediate object-URL revocation can interrupt downloads; unavailable/canceled sharing was not handled | Delayed revocation, real PDF file, native file/link sharing, clipboard fallback, cancellation/error handling |
| Resource requests | Overlapping or unmounted requests could update the wrong view | Abort and request-version guards; failed refreshes preserve existing data |
| Authentication | A second 401 after token refresh left an invalid session in memory | Clear the token and invoke the existing sign-out event; bound request/refresh timeouts |
| Subscription refresh | Concurrent ordinary refreshes could let an older response overwrite a newer status | Monotonic response-version guard; payment verification continues to require backend confirmation |
| Product editor | Rehydrating draft state in an effect could overwrite edits | Remount editor by product identity; keep draft state stable |
| Product prices | Removing nonnumeric characters could turn `-29` into positive `29` | Strict nonnegative decimal parsing and visible validation errors |
| Product metadata | Hardcoded category options could omit existing backend categories; zero inventory was presented as real stock | Include existing categories; label unsupported quantity as not tracked |
| Customers | VIP filtering treated cents as dollars, and new/returning filters disagreed with the summary | Correct currency parsing; consistent one-order/new and repeat-order segments |
| Reports | “This year” was a rolling 365 days; future orders and UTC/local day mismatches could skew figures | Calendar-year boundary, future-order exclusion and consistent local daily buckets |
| Revenue comparison | Previous-period revenue was always zero and comparison areas were stacked | Actual previous-period paid revenue; independent comparison curves |
| Average order value | Paid revenue divided by all orders diluted the figure with unpaid orders | Paid revenue divided by paid-order count |
| Calendar | Daily revenue and total order count used different scopes | Both totals now use the selected calendar day |
| Navigation/exports | Overview/analytics links and several CSV buttons had no handlers | Working navigation and orders/customers/analytics CSV exports; spreadsheet-formula-safe cells |
| Theme | Blocked browser storage could crash theme initialization | Subscription-backed theme snapshot and in-memory fallback, retaining the same theme tokens |
| Domains | Clipboard/save failures could become unhandled or be hidden behind the dialog | Explicit errors, busy-state guard and in-dialog validation |
| Store builder | Saving reset the selected page; partially saved new blocks could remain after deletion/retry | Preserve selected page and server IDs, include created IDs in reconciliation, tolerate already-deleted records and guard editing during save |
| Lint | Next 16 was paired with ESLint config 15, preventing lint from loading | Matched `eslint-config-next` to 16.4.5 and corrected detected errors |

All existing global CSS was preserved. The SHA-256 of the global-CSS diff before and after this task was identical: `a44cc975f9ec3978e0bf24473ef516b11af2336106a61c1110762581920ff994`. Existing invoice table, receipt, button and theme classes were reused; no unrelated layout was redesigned.

## Validation

- TypeScript: `npx tsc --noEmit` passes.
- Lint: runs successfully, with zero errors and three existing remote-image optimization warnings.
- Frontend regression suite: seven test files cover auth/proxy, billing, delayed verification, invoices/share-data safety, CSV escaping, prices and report boundaries.
- Backend invoice/OpenAPI regressions: 12 cases pass, including cross-customer/tenant/checkout checks, unrelated/unpaid invoice exclusion, historical subscriptions, pagination and generated contract consistency.
- Actual existing store invoice: one paid subscription invoice, USD 29.00, read through the final backend invoice services. No second charge was initiated.
- Unauthorized invoice-list HTTP requests return 401 at both the backend and frontend proxy.
- Isolated Chrome audit: overview, products, orders, customers, discounts, analytics, settings, domains and store render without runtime exceptions. Login email validation, password visibility and signup password mismatch checks pass.
- Invoice browser checks: generated PDF parsed successfully with the expected receipt title; native file sharing was simulated, clipboard fallback passed, empty/error/retry states passed, and light/dark/mobile screenshots passed. Zero payment/mutation requests were sent.
- Browser artifacts are under `artifacts/`, with machine-readable results in `artifacts/frontend-audit-browser.json`. `scripts/frontend-audit.mjs` reproduces the UI checks using intercepted synthetic API responses; these are not claims of a logged-in owner browser session or a real outbound share.

## Remaining findings and limits

| Priority | Item | Practical effect / next step |
|---|---|---|
| Moderate | Four dependency advisories in the existing `shadcn` → `ts-morph` / `minimatch` chain | No high/critical advisories in the checked snapshot. npm proposes a breaking CLI downgrade, so no forced upgrade/downgrade was applied. Review toolchain dependencies separately; the CLI is currently declared as a runtime dependency. |
| Low | Three direct remote-image warnings | Images render, but lack Next image optimization. Configure an intentional image-host/optimization policy before changing these components. |
| Feature gap | Discount mutations, customer-profile mutations, inventory quantities, traffic/notification data and several store preferences lack backend support | Those functions remain unavailable or clearly marked, rather than fabricated. |
| Feature gap | Image uploads, custom SKU/inventory, product deletion controls, template selection and custom-domain disconnection are not fully exposed by the restored UI | Some backend routes exist, but adding new controls is outside this task's instruction to retain other designs. Existing unsupported controls are disabled or documented. |
| Export tradeoff | Receipt PDF text is rasterized for Unicode/theme consistency | Downloadable/shareable and readable, but not text-searchable. Use the original Stripe invoice for full accounting detail. |
| Build environment | Production build could not complete here | Sandboxed attempt could not fetch Google Fonts; elevated retry failed when the Tailwind/Turbopack loader attempted to bind a worker port (`Operation not permitted`). TypeScript, lint and running development-page checks passed. Production-build success is not claimed. |
| Browser scope | Real-owner browser authentication and another payment were not exercised | Ownership was tested in backend cases and the existing invoice was checked read-only. UI tests use safe controlled fixtures. |

The original Stripe invoice is available through its verified hosted link and Manage billing. Receipt downloads generate a themed local PDF from verified invoice data; the abandoned external PDF transport and routes were removed. Automatic approval review rejected following redirects before checking each destination, and the final implementation does not perform that action.
