# Frontend follow-up review — 17 November 2026

> Resolution: the frontend findings below have been addressed. See [completed fixes and backend handoff](frontend-fixes-and-backend-handoff.md) for behavior, validation and remaining backend capabilities. This review remains as the original findings record.

Reviewed current authentication, API/session layer, subscription operation verification, builder draft persistence, dashboard pages, reports and invoice components after the reliability integration and authentication focus fix. Findings below are confirmed from current source; browser reproduction was not rerun during this review. No application behavior or styling was changed.

## Findings, in recommended order

### 1. Subscription refresh errors hide an otherwise loaded workspace — P1

`src/components/dashboard/pro-access-gate.tsx:15` checks error before considering an existing subscription snapshot. The provider intentionally retains that snapshot when a refresh fails (`subscription-provider.tsx:102`). A temporary focus/manual-refresh network failure therefore replaces gated pages with an error screen. Define a bounded stale-access policy and show recoverable refresh errors without unnecessarily replacing usable pages; keep backend authorization authoritative and respect known expiry.

### 2. Manual-review payment checks restart on focus — P2, integration follow-up

`subscription-provider.tsx:80` retains the payment target for review, while clearing the verifier. `refresh` at line 94 starts a verifier whenever a target remains. The window-focus/visibility handler at line 130 calls that same refresh. Switching tabs can consequently restart an operation that the UI says requires manual refresh/support, bypassing the previous verifier's in-memory cooldown. Keep the target for explicit action, but distinguish user refresh from background focus refresh and preserve next-check timing across verifier instances. The preceding integration's manual-review handling is incomplete in this respect.

### 3. Permanent operation lookup errors are retried indefinitely — P2, integration follow-up

`src/lib/subscription-verification.ts:72` handles all thrown HTTP errors like a transient network failure. An invalid or unknown operation returning 400/404 never reaches an unsuccessful/review branch; it keeps polling with no useful recovery message. Treat permanent lookup/auth errors separately from 429/5xx/network errors. An unknown operation should become unresolved/review, not a fabricated failed or paid purchase.

### 4. Order date filtering remains locale-dependent and includes future dates — P2

`src/app/dashboard/orders/page.tsx:19` formats the timestamp using the browser locale, then line 84 reparses that display string. Day/month formats may be invalid or interpreted incorrectly. The range test has no future bound and uses a mount-time clock. Keep ISO/numeric timestamps separately, compare lower and upper bounds and update the time anchor appropriately.

### 5. Checkout can fail when browser storage is blocked — P2

`src/lib/billing.ts:87–99` accesses sessionStorage without catching SecurityError/quota failures. Checkout can fail before contacting the backend; reset can throw as well. Use guarded, account-scoped operation-key storage and a clear in-memory fallback. Do not sacrifice safe retries. Keys currently use only the plan name, so switching accounts in the same tab also reuses the previous account's local key; backend ownership/idempotency scoping must remain authoritative.

### 6. Builder shows Saved after unsaved edits — P2

`src/components/dashboard/store-builder.tsx:245` sets saved true, but editing handlers at lines 170–211 and page/reordering handlers do not clear it. The button at line 364 can still say Saved after content has changed. Track dirty state against the last canonical draft; clear saved status on every actual mutation.

### 7. Rejected draft validation traps editing behind retry recovery — P2

The catch at `store-builder.tsx:247` sets retryRequired for every failure, locking editing and retaining the exact rejected request. For deterministic 400/413 validation/payload failures, retry sends the same invalid payload and the user cannot correct it in place; the remaining route is export/discard/reload. Separate ambiguous outcomes that require an identical retry from authoritative rejections that permit correcting the local draft with a new operation. Preserve local edits and revision/idempotency safeguards.

### 8. Unsaved builder edits are lost on navigation/reload before Save — P2

Only a submitted pending save is persisted (`store-builder.tsx:236–237`). Ordinary edits remain component state, with no dirty-navigation warning/recovery draft. Refreshing or leaving before Save loses them. Add account-scoped draft recovery and/or a clear unsaved-change warning. The current JSON export is exposed only after a failed save, and there is no import/merge UI.

### 9. Catalog request failures are hidden in analytics — P2

`src/hooks/use-store-reports.ts:7` returns the orders resource only; catalog loading/error/retry are dropped. Successful orders plus failed products renders apparently successful reports with missing product descriptions/images. Expose partial-data state and retry both resources.

### 10. Builder page naming can collide with existing metadata — P2

`store-builder.tsx:273` derives a name from page count, then overwrites that key in pageBlocks. For an imported/stored page list such as Home page and Page 2, New page generates Page 2 again and clears that page's draft entries. Pick a unique name/identifier against existing pages before adding it.

### 11. Undo/Redo controls remain inert — P3

`store-builder.tsx:372` renders buttons without handlers. Implement draft history or disable/explain the controls. Atomic persistence did not implement editor history.

## Incomplete features and release limits

- There is still no draft publish endpoint. Private draft saves intentionally do not update the public storefront; this is an explicit backend contract, not an atomic-save regression.
- Discounts, standalone customer editing, image uploads, SKU/inventory controls and several settings remain incomplete/disabled.
- Customer totals count all orders while the detail labels them Completed purchases (`customers/page.tsx`); clarify whether the metric means all orders or paid/completed orders.
- Full-collection client aggregation remains a scaling concern; coordinate aggregate/pagination support with the backend.
- Receipt PDFs remain rasterized and abbreviate long invoice details. The original hosted Stripe invoice is the full-document path.
- No new dependency advisory claim is made: the previous recorded audit needs refreshing before release.

## Checks rerun

- `npx tsc --noEmit`: passed.
- `npm run lint`: passed with zero errors and three existing image-optimization warnings.
- `node --test tests/*.test.mjs`: seven test files passed, zero failures.

Existing tests do not cover all the recovery/dirty-state paths above. This review did not repeat the isolated browser suite, make a real payment, authenticate as the owner, or validate a production build. The prior build-environment limitation remains unresolved. Existing operation and atomic-save unit/browser evidence remains documented separately in `reliability-frontend-integration.md`.

Most findings are frontend-only. Publishing needs a new backend capability; analytics scaling benefits from backend aggregates. Handling existing operation outcomes, focus behavior, validation responses and revision conflicts can be corrected against the current APIs.
