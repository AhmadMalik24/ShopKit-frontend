// Recurring subscriptions are owned by the authenticated backend billing API.
// Retire the old one-time charge to prevent obsolete clients charging for Pro.
export async function POST() {
  return Response.json({ error: "This checkout has been retired. Use /api/v1/billing/checkout-session to start a subscription." }, { status: 410 });
}
