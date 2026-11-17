# Frontend fixes and remaining backend work

Implemented after the 17 November 2026 follow-up review. No backend files or existing global CSS were changed in this task.

## Frontend fixes completed

- Subscription refresh failures retain recently verified UI access for at most five minutes, never beyond a known trial/period expiry. The page displays a retry warning; backend authorization still enforces every action. Initial/expired/too-old access failures still block safely.
- Payment review markers remain paused during focus/visibility refresh and after reload. Explicit checks respect their stored next-check time. Permanent 400/401/403/404/410 operation errors stop polling with review guidance rather than retrying forever. Unknown operations never become fabricated payment successes/failures.
- Checkout keys are guarded against blocked browser storage, retained in memory for same-tab retries and scoped by account/store/plan. Legacy unscoped keys are not reused across accounts. Cross-reload recovery is unavailable when storage is blocked; backend operation ownership remains authoritative.
- Order filters compare original timestamps, retain timezone/time precision, reject invalid/future dates and update their clock every 30 seconds/on range changes.
- Builder mutations clear Saved status and track dirty state. Functional Undo/Redo keeps up to 100 prior editor snapshots; history resets on canonical load/save.
- Builder edits are saved locally in account-scoped sessionStorage before submission and restored on navigation/reload. Their original server revision is retained, so newer server drafts cannot be silently overwritten. Reload/close warnings cover unsaved edits; internal link navigation warns when recovery storage is unavailable. Browser back/forward without available storage is not a reliable persistence mechanism: save/download first.
- Authoritative draft validation/payload rejections unlock editing and discard only the rejected operation key. Network/uncertain responses still retry the exact original key/body; conflicts still require deliberate recovery. JSON export and server-reload recovery are available for dirty edits.
- New page names are chosen against all existing names; duplicate blocks receive UUID-based client IDs.
- Overview/analytics expose product-loading failures and retry both order/catalog requests. Customer order counts now say All orders instead of Completed purchases.

Unsaved edit restoration is best-effort browser recovery, not server autosave. Storage quotas/browser policies can disable it; it does not publish anything. Undo history itself is not persisted across reloads.

## Validation

TypeScript and all eight frontend regression test files pass. Lint has zero errors and the three existing image warnings. Added cases cover blocked-storage/account-scoped checkout keys, bounded cached access, permanent billing lookup failures and timestamp boundaries.

`scripts/frontend-fixes-audit.mjs` uses fully intercepted synthetic APIs. Browser checks passed for Undo/Redo, unsaved-edit restoration, editable validation failure, exact uncertain-save retries, dirty status, unique page names, paused payment review on focus, permanent lookup recovery, cached-access warning and visible partial-report errors. Runtime/protocol error arrays are empty. Evidence: `artifacts/frontend-fixes-browser.json`.

No real charge, owner impersonation, outbound share or live block write was performed. Production build and actual bank-authentication/webhook behavior were not verified in this task. The final storage-unavailable link guard was checked with TypeScript/lint; the browser run used available sessionStorage.

## Backend work still needed

The existing payment-operation and atomic-draft APIs already support these frontend fixes. No additional billing endpoint is required to fix the reviewed frontend bugs.

### Required to publish builder changes

Add an explicit authenticated publish operation, for example `POST /api/v1/blocks/draft/publish` (proposed path, not an existing route).

- Require an expected draft revision and idempotency key.
- Verify tenant ownership, subscription permission and the complete draft before mutation.
- Promote the exact private snapshot into live/public blocks atomically, preserving content, ordering, visibility, styles and page/name metadata.
- Reject stale revisions and foreign IDs without partial changes.
- Make lost-response retries safe; return published revision/time and canonical state.
- Keep ordinary draft saves private. Expose published revision/time so the frontend can distinguish Saved draft from Published.
- Add cross-tenant, rollback, revision-conflict and retry tests; update Swagger.

### Needed for scale

Add tenant-scoped reporting aggregates and documented pagination for large order/product/customer datasets. Define paid revenue, order status, date boundaries/timezone, previous-period comparison, top products and customer identity consistently. Return exact currency amounts and distinguish incomplete datasets from complete totals. Existing client calculations are suitable only when the full dataset is returned.

### Needed only to complete the unfinished product features

- Discounts: persisted promotion CRUD plus authoritative checkout validation, expiry, usage limits, eligibility and atomic redemption.
- Standalone customers: stable tenant-owned customer identities/profile CRUD and order linkage if independently editable profiles are desired.
- Inventory/SKU: persisted SKU/quantity fields, validation and concurrency-safe reservation/decrement/release rules tied to order/payment transitions.
- Custom domains: ownership/DNS verification and provisioning status if the UI should claim a domain is live. Existing assignment alone does not provision DNS/TLS.
- Additional preferences/notifications/traffic analytics: defined persistence/event contracts before enabling currently unsupported controls.

### Existing APIs: do not duplicate

Backend OpenAPI already exposes product CRUD, `/uploads/presign`, `/uploads/delete`, template application and custom-domain removal. Their UI gaps do not automatically require new routes. Integrate existing contracts when those features are scoped. The backend documentation flags upload validation/storage readiness and product-media cleanup for review; validate those implementation/operational details before exposing uploads/deletion broadly. Current runtime failure or exploitability was not independently established here.

Payment operations, invoice ownership, webhook processing and private draft saves should retain their existing contracts. A background reconciliation scheduler/shared rate-limit store may improve production operations, but is separate from the frontend defects fixed above.
