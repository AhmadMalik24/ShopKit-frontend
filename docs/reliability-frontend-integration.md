# Reliable billing operations and unpublished builder drafts

Implemented 17 November 2026 against the backend handoff `ShopKit/docs/reliable-billing-and-draft-saves.md`.

## Payments

The frontend retains the checkout response's optional `operationId` alongside subscription ID and selected plan. Verification calls `GET /billing/operations/{operationId}`; older pending markers and bank-authentication returns can use the subscription ID instead. Existing embedded Stripe Elements checkout and styling remain intact.

Operation completion grants UI access only when the returned canonical subscription matches the purchased subscription and plan and has active/trialing status and backend workspace access. Pending responses retain the previously displayed plan. Polls are serialized, honor `pollAfterSeconds`/`nextCheckAt` and HTTP `Retry-After`, and use increasing fallback delays. Focus/manual checks cannot bypass the active verifier's delay.

Unsuccessful outcomes stop automatic polling, adopt the canonical current subscription and show the backend reason with retry/management guidance. Manual-review outcomes stop background polling and retain the target for an explicit Refresh billing status check. No timeout grants access, creates another payment or asserts failure. Retryable failures reuse existing checkout idempotency behavior; terminal operations are not automatically replaced.

## Builder

The builder reads `GET /blocks/draft` and saves the complete ordered private draft through one `PUT /blocks/draft`. It no longer creates, updates or deletes live `/blocks` records. Draft revision, stable client IDs, existing persisted IDs, visibility, nested configuration/styles/animation, page metadata and element names (`config._builderName`) are preserved. Empty pages are restored from metadata.

Each deliberate save retains one exact serialized request and idempotency key in memory and, where available, account-scoped sessionStorage before submission. An uncertain response locks draft mutations and offers retry of the identical operation. Reload restores that retry record. Successful replay adopts the returned canonical draft, including a newer revision returned by the server; it never reapplies an older snapshot over that draft.

Revision/idempotency conflicts preserve local edits. The recovery controls let the owner download the pending JSON before deliberately discarding local work and loading the server draft. No automatic conflict merge or blind revision replacement occurs. Blocked storage retains safe retries within the current tab; pending-operation recovery across reload is unavailable in that case.

**Save draft is not Publish.** Private draft changes do not update live blocks or the public storefront. The backend handoff explicitly provides no publish endpoint. Undo/Redo and other backlog features remain outside this integration.

## Validation

- `npx tsc --noEmit` passed.
- `npm run lint` passed with zero errors and the three existing image warnings.
- All seven frontend regression test files passed. Operation cases cover exact subscription/access matching, pending-versus-completed responses, server delays, rate limits, unsuccessful/manual-review stops, concurrent checks and late results after disposal.
- `scripts/reliability-audit.mjs` passed in isolated Chrome with intercepted synthetic APIs. It exercised a server-committed save followed by an error response, exact key/body retry, name persistence after reload, visible revision conflict, no live block writes, unsuccessful payment UI and completed payment UI. Runtime/protocol error arrays were empty. Results: `artifacts/reliability-integration-browser.json`.
- The existing invoice browser harness was updated to understand the new draft GET contract; the full invoice harness was not rerun for this integration.
- No real-owner credentials, Stripe confirmation, real charge or production build was exercised. Production-build limitations from the earlier report still apply. Backend services were inspected read-only; no backend files were changed.
