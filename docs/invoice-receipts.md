# Subscription invoices and receipts

Paid Growth/Pro subscription invoices appear in the existing Billing → Invoices table. Select a row or its receipt icon to open the existing themed receipt dialog. Download saves a PDF payment receipt; Share uses a PDF file where native sharing supports it, otherwise a genuine Stripe hosted-invoice link. Browsers without native sharing copy the link or receipt details to the clipboard. Canceling the share sheet is handled quietly.

The backend project at `/home/ahmadmalik/Desktop/ShopKit` now exposes:

- `GET /api/v1/billing/invoices` → `{ success, data: { invoices, nextCursor }, error }`.
- `GET /api/v1/billing/invoices?cursor=in_...` → next history page.
- `GET /api/v1/billing/invoices/:id` → the selected paid invoice and receipt details.

All routes use the existing owner authentication and current store-ownership check, and remain available after a plan expires. The service also verifies the Stripe customer, subscription tenant metadata, billing action and persisted checkout binding. Other stores' invoices, unrelated wallet/order invoices and unpaid invoices cannot be displayed as paid subscription receipts. Stripe queries are read-only; this feature never creates an invoice or payment. Responses are `no-store`, and private invoice links are not logged or persisted in browser storage.

History refreshes when the subscription changes or payment verification completes. Loading, empty, error/retry and pagination states use the original section and button classes. The receipt is portaled to the theme root so animated cards cannot constrain its fixed positioning; focus remains inside the dialog, Escape closes it, focus returns to the opener, and mobile height is bounded. No global CSS was changed for this feature.

The downloaded document is a **ShopKit payment receipt generated from authenticated invoice data**, not a byte-for-byte copy of Stripe's original invoice PDF. It preserves the actual invoice number, paid date, customer details, paid currency/amount and theme palette. The PDF uses browser-rendered text images to support Unicode names without downloading fonts; its metadata contains the invoice number and paid amount, but its visible text is not selectable. Very long item descriptions are abbreviated; the original fully itemized Stripe invoice remains accessible via its hosted link and Manage billing.

PDF generation runs locally with a lazy-loaded `pdf-lib` module. No external PDF URL needs to be fetched or followed, and no card data or Stripe secret key enters the browser. An external PDF transport experiment was removed after network failures and automatic review rejected automatic redirect following before destination validation. There is no external-PDF proxy or curl dependency in the final implementation.

Verification included the actual existing paid USD 29 invoice through backend read-only services, invoice ownership and pagination regressions, unauthenticated HTTP 401 checks, and isolated browser tests of light/dark/mobile receipts, generated PDF parsing, simulated native file sharing, clipboard fallback, empty/error/retry states and all dashboard routes. Browser fixtures do not impersonate the real owner's session or send external shares.

Primary references: [Stripe invoice listing](https://docs.stripe.com/api/invoices/list), [Stripe invoice fields](https://docs.stripe.com/api/invoices/object), [Web Share API](https://developer.mozilla.org/en-US/docs/Web/API/Navigator/share), [PDF-LIB](https://pdf-lib.js.org/docs/api/classes/pdfdocument).
