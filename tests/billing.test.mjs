import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';

function compile(file) {
  return ts.transpileModule(readFileSync(new URL(file, import.meta.url), 'utf8'), { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
}
const dataUrl = source => `data:text/javascript;base64,${Buffer.from(source).toString('base64')}`;
async function billing() {
  const apiUrl = dataUrl(compile('../src/lib/api.ts'));
  return import(`${dataUrl(compile('../src/lib/billing.ts').replace('"./api"', JSON.stringify(apiUrl)))}#${Math.random()}`);
}
const access = overrides => ({ canUseWorkspace: true, canManageProducts: true, canManageOrders: true, canManageCustomers: true, canManageStoreSettings: true, canUseCustomDomain: false, canUseAnalytics: false, canManageAccount: true, ...overrides });

test('Starter trial opens core workspace while Growth adds domains and Pro adds analytics', async () => {
  const { canVisit } = await billing();
  for (const path of ['/dashboard', '/dashboard/products', '/dashboard/orders', '/dashboard/customers', '/dashboard/store']) assert.equal(canVisit(path, access()), true, path);
  assert.equal(canVisit('/dashboard/domains', access()), false);
  assert.equal(canVisit('/dashboard/analytics', access()), false);
  assert.equal(canVisit('/dashboard/domains', access({ canUseCustomDomain: true })), true);
  assert.equal(canVisit('/dashboard/analytics', access({ canUseAnalytics: true })), true);
  const expired = access({ canUseWorkspace: false });
  assert.equal(canVisit('/dashboard/products', expired), false);
  assert.equal(canVisit('/dashboard/billing', expired), true);
  assert.equal(canVisit('/dashboard/settings', expired), true);
  assert.equal(canVisit('/dashboard/products', access({ canManageProducts: false })), false);
});

test('checkout retries retain the same operation key and only send the selected plan', async () => {
  const originalFetch = globalThis.fetch;
  const originalWindow = globalThis.window;
  const stored = new Map();
  globalThis.window = { sessionStorage: { getItem: key => stored.get(key) || null, setItem: (key, value) => stored.set(key, value), removeItem: key => stored.delete(key) } };
  const { startSubscription, resetCheckoutAttempt } = await billing();
  const keys = [];
  globalThis.fetch = async (url, init) => {
    assert.equal(url, '/api/v1/billing/checkout-session');
    assert.deepEqual(JSON.parse(init.body), { plan: 'growth_monthly' });
    keys.push(init.headers.get('Idempotency-Key'));
    if (keys.length === 1) throw new TypeError('Network connection lost');
    return Response.json({ success: true, data: { sessionId: 'cs_example', url: 'https://checkout.stripe.com/example', status: 'open' } });
  };
  try {
    await assert.rejects(startSubscription('growth_monthly'), /Network connection lost/);
    await startSubscription('growth_monthly');
    assert.equal(keys[0], keys[1]);
    resetCheckoutAttempt('growth_monthly');
    await startSubscription('growth_monthly');
    assert.notEqual(keys[1], keys[2]);
  } finally { globalThis.fetch = originalFetch; globalThis.window = originalWindow; }
});

test('billing redirects accept Stripe HTTPS destinations and reject arbitrary redirects', async () => {
  const originalWindow = globalThis.window;
  let destination;
  globalThis.window = { location: { assign: url => { destination = url; } } };
  try {
    const { billingRedirect } = await billing();
    billingRedirect('https://billing.stripe.com/p/session/test');
    assert.equal(destination, 'https://billing.stripe.com/p/session/test');
    assert.throws(() => billingRedirect('https://example.com/steal'));
    assert.throws(() => billingRedirect('https://checkout.stripe.com.example.com/steal'));
    assert.throws(() => billingRedirect('http://checkout.stripe.com/test'));
  } finally { globalThis.window = originalWindow; }
});

test('inline subscription payments require an invoice PaymentIntent secret, never a hosted URL', async () => {
  const { subscriptionPayment } = await billing();
  assert.throws(() => subscriptionPayment({ sessionId: 'cs_example', status: 'open', url: 'https://checkout.stripe.com/example' }), /On-page subscription payments/);
  assert.throws(() => subscriptionPayment({ subscriptionId: 'sub_example', status: 'incomplete', clientSecret: 'cs_example_secret_example', amountCents: 1200, currency: 'usd' }), /On-page subscription payments/);
  const payment = { subscriptionId: 'sub_example', status: 'incomplete', clientSecret: 'pi_example_secret_example', amountCents: 1200, currency: 'usd' };
  assert.deepEqual(subscriptionPayment(payment), { subscriptionId: payment.subscriptionId, clientSecret: payment.clientSecret, amountCents: 1200, currency: 'usd' });
  assert.throws(() => subscriptionPayment({ ...payment, amountCents: undefined }), /On-page subscription payments/);
});


test('pending invoice mappings can resume while paid subscribers explicitly manage billing', async () => {
  const { hasManagedSubscription } = await billing();
  assert.equal(hasManagedSubscription(null), false);
  assert.equal(hasManagedSubscription({plan:'starter',status:'trialing',stripeSubscriptionId:'sub_pending'}), false);
  assert.equal(hasManagedSubscription({plan:'pro',status:'incomplete',stripeSubscriptionId:'sub_pending'}), false);
  assert.equal(hasManagedSubscription({plan:'pro',status:'active',stripeSubscriptionId:'sub_paid'}), true);
  assert.equal(hasManagedSubscription({plan:'growth',status:'past_due',stripeSubscriptionId:'sub_unpaid'}), true);
  assert.equal(hasManagedSubscription({plan:'pro',status:'canceled',stripeSubscriptionId:'sub_ended'}), false);
});

test('zero-due/already-paid invoices refresh backend state without mounting Elements', async () => {
  const { invoiceAlreadyPaid } = await billing();
  const paid={subscriptionId:'sub_credit',status:'active',clientSecret:null,amountCents:0,currency:'usd',requiresPayment:false};
  assert.equal(invoiceAlreadyPaid(paid),true);
  assert.equal(invoiceAlreadyPaid({...paid,amountCents:1200}),true);
  assert.equal(invoiceAlreadyPaid({...paid,status:'incomplete'}),false);
  assert.equal(invoiceAlreadyPaid({...paid,requiresPayment:true}),false);
  assert.equal(invoiceAlreadyPaid({...paid,subscriptionId:undefined}),false);
  assert.equal(invoiceAlreadyPaid({...paid,amountCents:-1}),false);
});

test('backend billing error codes remain available for deliberate ended-operation recovery', async () => {
  const original=globalThis.fetch;
  globalThis.fetch=async()=>Response.json({success:false,error:'Operation ended',code:'billing_operation_completed'},{status:409});
  try {const api=await import(dataUrl(compile('../src/lib/api.ts'))+'#'+Math.random());await assert.rejects(api.api('/billing/checkout-session'),e=>e.code==='billing_operation_completed'&&e.status===409);}finally{globalThis.fetch=original;}
});

test('paid and pending plan cards check status without creating another purchase', async () => {
  const { planSelectionAction } = await billing();
  const pro = { id: 'pro_monthly', plan: 'pro', available: true };
  const starter = { plan: 'starter', status: 'trialing', stripeSubscriptionId: 'sub_pending', access: { canUseWorkspace: true } };
  assert.equal(planSelectionAction(pro, starter, true), 'check');
  assert.equal(planSelectionAction(pro, starter, false), 'purchase');
  const paid = { ...starter, plan: 'pro', status: 'active', stripeSubscriptionId: 'sub_paid' };
  assert.equal(planSelectionAction(pro, paid, false), 'current');
  assert.equal(planSelectionAction({ ...pro, id: 'growth_monthly', plan: 'growth' }, paid, false), 'manage');
  assert.equal(planSelectionAction({ ...pro, available: false }, starter, false), 'unavailable');
});

test('blocked storage retains checkout idempotency in memory and isolates account keys', async () => {
  const oldWindow=globalThis.window, oldFetch=globalThis.fetch;
  const keys=[];
  globalThis.window={sessionStorage:{getItem(){throw Error('blocked');},setItem(){throw Error('blocked');},removeItem(){throw Error('blocked');}}};
  globalThis.fetch=async (_,init)=>{keys.push(init.headers.get('Idempotency-Key'));return Response.json({success:true,data:{}});};
  try {
    const {startSubscription,resetCheckoutAttempt,setCheckoutScope}=await billing();
    setCheckoutScope({user:{email:'first@test'},tenant:{slug:'first'}});
    await startSubscription('pro_monthly');await startSubscription('pro_monthly');assert.equal(keys[0],keys[1]);
    setCheckoutScope({user:{email:'second@test'},tenant:{slug:'second'}});await startSubscription('pro_monthly');assert.notEqual(keys[1],keys[2]);
    resetCheckoutAttempt('pro_monthly');await startSubscription('pro_monthly');assert.notEqual(keys[2],keys[3]);
  } finally {globalThis.window=oldWindow;globalThis.fetch=oldFetch;}
});
test('cached access expires after five minutes and never passes a known subscription expiry', async()=>{
 const {canRetainSubscription}=await billing();const value={status:'active',currentPeriodEnd:new Date(700000).toISOString()};
 assert.equal(canRetainSubscription(value,100000,200000),true);
 assert.equal(canRetainSubscription(value,100000,400001),false);
 assert.equal(canRetainSubscription({...value,currentPeriodEnd:new Date(150000).toISOString()},100000,200000),false);
 assert.equal(canRetainSubscription(null,100000,200000),false);
 assert.equal(canRetainSubscription({...value,status:'trialing',trialEndsAt:new Date(150000).toISOString()},100000,200000),false);
});
