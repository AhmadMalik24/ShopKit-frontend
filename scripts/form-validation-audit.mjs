import { writeFile, mkdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
const projectRoot = fileURLToPath(new URL("../", import.meta.url));
// All account/billing APIs are intercepted: this tests presentation and behavior,
// never owner authentication, Stripe payments or outbound sharing.
await mkdir(projectRoot + "artifacts", { recursive: true });
const state = {
  plan: "pro",
  status: "active",
  stripeSubscriptionId: "sub_browser_test",
  stripeCustomerId: "cus_browser_test",
  currentPeriodEnd: new Date(Date.now() + 30 * 86400000).toISOString(),
  trialEndsAt: null,
  cancelAtPeriodEnd: false,
  limits: { products: null },
  access: {
    canUseWorkspace: true,
    canManageProducts: true,
    canManageOrders: true,
    canManageCustomers: true,
    canManageStoreSettings: true,
    canAcceptOrders: true,
    canUseCustomDomain: true,
    canUseAnalytics: true,
    canManageAccount: true,
  },
};
const receipt = {
  id: "in_browserTest",
  number: "TEST-2026-001",
  description: "Pro monthly subscription",
  status: "paid",
  currency: "usd",
  amountPaidCents: 2900,
  totalCents: 2900,
  subtotalCents: 2900,
  createdAt: "2026-11-17T07:00:00Z",
  paidAt: "2026-11-17T07:00:00Z",
  storeName: "Browser Audit Store",
  customerName: "Test Owner",
  customerEmail: "owner@example.test",
  hostedInvoiceUrl: "https://invoice.stripe.com/i/browser-test",
  hasPdf: true,
  lines: [
    { description: "Pro monthly subscription", quantity: 1, amountCents: 2900 },
  ],
  linesHasMore: false,
};
const real = { receipt, page: { invoices: [receipt], nextCursor: null } };
const plans = {
  plans: [
    {
      id: "starter_trial",
      plan: "starter",
      name: "Starter trial",
      amountCents: 0,
      currency: "usd",
      interval: null,
      trialDays: 14,
      available: true,
      limits: { products: 25 },
      features: { analytics: false, customDomain: false },
    },
    {
      id: "growth_monthly",
      plan: "growth",
      name: "Growth",
      amountCents: 1200,
      currency: "usd",
      interval: "month",
      trialDays: 0,
      available: true,
      limits: { products: 250 },
      features: { analytics: false, customDomain: true },
    },
    {
      id: "pro_monthly",
      plan: "pro",
      name: "Pro",
      amountCents: 2900,
      currency: "usd",
      interval: "month",
      trialDays: 0,
      available: true,
      limits: { products: null },
      features: { analytics: true, customDomain: true },
    },
  ],
};
const target = await (
  await fetch("http://localhost:9223/json/new?about:blank", { method: "PUT" })
).json();
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((r) => ws.addEventListener("open", r, { once: true }));
let id = 0;
const pending = new Map();
const runtimeErrors = [];
const protocolErrors = [];
const requests = [];
let invoiceMode = "real";
function send(method, params = {}) {
  const n = ++id;
  return new Promise((resolve, reject) => {
    pending.set(n, { resolve, reject });
    ws.send(JSON.stringify({ id: n, method, params }));
  });
}
ws.addEventListener("message", (event) => {
  const m = JSON.parse(event.data);
  if (m.id) {
    const p = pending.get(m.id);
    pending.delete(m.id);
    if (p) {
      if (m.error) p.reject(Error(m.error.message));
      else p.resolve(m.result);
    }
    return;
  }
  if (m.method === "Runtime.exceptionThrown")
    runtimeErrors.push(
      m.params.exceptionDetails.exception?.description ||
        m.params.exceptionDetails.text,
    );
  if (m.method === "Fetch.requestPaused")
    void (async () => {
      const { requestId, request } = m.params;
      const path = new URL(request.url).pathname;
      requests.push({ method: request.method, path, body: request.postData });
      let data = [];
      let status = 200;
      if (request.method !== "GET") {
        status = 403;
        data = null;
      } else if (path.endsWith("/auth/me"))
        data = {
          user: { name: "UI Audit", email: "invoice-audit@example.test" },
          tenant: { name: "Postman Test Store", slug: "invoice-audit" },
        };
      else if (path.endsWith("/blocks/draft"))
        data = { revision: 0, blocks: [], pageMetadata: {}, published: false };
      else if (path.endsWith("/billing/subscription")) data = state;
      else if (path.endsWith("/billing/plans")) data = plans;
      else if (path.endsWith("/billing/invoices")) {
        if (invoiceMode === "error") {
          status = 503;
          data = null;
        } else
          data =
            invoiceMode === "empty"
              ? { invoices: [], nextCursor: null }
              : real.page;
      } else if (path.includes("/billing/invoices/")) data = real.receipt;
      else if (path.endsWith("/stripe/wallet")) data = { balanceCents: 991900 };
      else if (path.endsWith("/tenants/me"))
        data = {
          id: "audit",
          name: "Postman Test Store",
          slug: "invoice-audit",
          primary_color: "#0f766e",
          secondary_color: "#55DBE1",
          custom_domain: null,
        };
      await send("Fetch.fulfillRequest", {
        requestId,
        responseCode: status,
        responseHeaders: [{ name: "Content-Type", value: "application/json" }],
        body: Buffer.from(
          JSON.stringify({
            success: status === 200,
            data,
            error: status === 200 ? null : "Temporary invoice service error",
          }),
        ).toString("base64"),
      });
    })().catch((error) => {
      if (!error.message.includes("Invalid InterceptionId"))
        protocolErrors.push(error.message);
    });
});
const evaluate = async (expression) => {
  const r = await send("Runtime.evaluate", {
    expression,
    returnByValue: true,
    awaitPromise: true,
  });
  if (r.exceptionDetails)
    throw Error(
      r.exceptionDetails.exception?.description || r.exceptionDetails.text,
    );
  return r.result.value;
};
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
async function wait(expression, label) {
  for (let i = 0; i < 60; i++) {
    if (await evaluate(`document.body && (${expression})`)) return;
    await pause(250);
  }
  await writeFile(
    "/tmp/shopkit-browser-audit-failure.json",
    JSON.stringify({
      label,
      body: await evaluate("document.body?.innerText"),
      requests: requests.slice(-20),
      runtimeErrors,
      protocolErrors,
    }),
  );
  throw Error("Timed out: " + label);
}
await send("Page.enable");
await send("Runtime.enable");
await send("Emulation.setTimezoneOverride", { timezoneId: "Asia/Karachi" });
await send("Emulation.setDeviceMetricsOverride", {
  width: 1440,
  height: 1100,
  deviceScaleFactor: 1,
  mobile: false,
});
await send("Fetch.enable", {
  patterns: [
    { urlPattern: "http://localhost:3001/api/v1/*", requestStage: "Request" },
  ],
});

async function fill(values) {
  await evaluate(
    `for(const [name,value] of Object.entries(${JSON.stringify(values)})){document.querySelector('input[name="'+name+'"]').value=value;}document.querySelector('form').requestSubmit()`,
  );
}
async function authPage(path) {
  await send("Page.navigate", { url: "http://localhost:3001/" + path });
  await wait(`!!document.querySelector('input[name="password"]')`, "auth page");
  await wait(
    `(()=>{const input=document.querySelector('input[name="password"]');if(input?.type==='text')return true;document.querySelector('button[aria-label="Show password"]')?.click();return false;})()`,
    "hydration",
  );
}
await authPage("login");
await fill({ email: "invalid", password: "secret123" });
await wait(
  `document.body.innerText.includes('Enter a valid email address')`,
  "email Joi error",
);
await fill({ email: "owner@example.com", password: "12345" });
await wait(
  `document.body.innerText.includes('Your password must be at least 6 characters')`,
  "password Joi error",
);
if (requests.some((r) => r.method !== "GET"))
  throw Error("Invalid login submitted");
await authPage("signup");
const signup = {
  name: "Test Owner",
  store_name: "Test Store",
  email: "owner@example.com",
  password: "secret123",
  confirmPassword: "different",
};
await fill(signup);
await wait(
  `document.body.innerText.includes('Your passwords do not match')`,
  "password confirmation",
);
await fill({ ...signup, name: "ab", confirmPassword: "secret123" });
await wait(
  `document.querySelector('.auth-error')?.textContent.includes('Full name')`,
  "name length",
);
if (requests.some((r) => r.method !== "GET"))
  throw Error("Invalid signup submitted");
await fill({
  ...signup,
  name: " Test Owner ",
  email: " owner@example.com ",
  confirmPassword: "secret123",
});
await wait(
  `document.body.innerText.includes('Temporary invoice service error')`,
  "backend error preserved",
);
const registration = requests.find(
  (r) => r.method === "POST" && r.path.endsWith("/auth/register"),
);
const payload = JSON.parse(registration.body);
if (
  payload.confirmPassword !== undefined ||
  payload.email !== "owner@example.com" ||
  payload.name !== "Test Owner"
)
  throw Error("Signup payload normalization changed");
const postsBefore = requests.filter((r) => r.method !== "GET").length;
await send("Page.navigate", {
  url: "http://localhost:3001/dashboard/products",
});
await wait(
  `!![...document.querySelectorAll('button')].find(b=>b.textContent.includes('Add product')&&!b.disabled)`,
  "products ready",
);
await evaluate(
  `[...document.querySelectorAll('button')].find(b=>b.textContent.includes('Add product')).click()`,
);
await wait(
  `!!document.querySelector('.product-editor-modal')`,
  "product editor",
);
const change = async (selector, value) => {
  await evaluate(
    `(()=>{const input=document.querySelector(${JSON.stringify(selector)});Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,${JSON.stringify(value)});input.dispatchEvent(new Event('input',{bubbles:true}));})()`,
  );
  await pause(100);
};
await change(".product-editor-main .editor-two-col input", "-29");
await evaluate(
  `[...document.querySelectorAll('button')].find(b=>b.textContent.includes('Save product')).click()`,
);
await wait(
  `document.body.innerText.includes('Enter a non-negative price')`,
  "product price error",
);
if (requests.filter((r) => r.method !== "GET").length !== postsBefore)
  throw Error("Invalid product submitted");
await send("Page.navigate", {
  url: "http://localhost:3001/dashboard/settings",
});
await wait(
  `!!document.querySelector('.settings-save-button')&&!document.body.innerText.includes('Loading your store…')`,
  "settings ready",
);
await change(".settings-field-grid label input", "a");
await evaluate(`document.querySelector('.settings-save-button').click()`);
await wait(
  `document.querySelector('.auth-error')?.textContent.includes('Store name')`,
  "settings schema",
);
if (requests.filter((r) => r.method !== "GET").length !== postsBefore)
  throw Error("Invalid settings submitted");
await send("Page.navigate", { url: "http://localhost:3001/dashboard/domains" });
await wait(
  `!![...document.querySelectorAll('button')].find(b=>b.textContent.includes('Connect domain'))`,
  "domains ready",
);
await evaluate(
  `[...document.querySelectorAll('button')].find(b=>b.textContent.includes('Connect domain')).click()`,
);
await wait(`!!document.querySelector('.domains-modal')`, "domain modal");
await change(".domains-form-label input", "bad domain.com");
await evaluate(
  `document.querySelector('.domains-modal .add-product-button').click()`,
);
await wait(
  `document.querySelector('.domains-modal')?.innerText.includes('Enter a valid domain')`,
  "domain schema",
);
if (requests.filter((r) => r.method !== "GET").length !== postsBefore)
  throw Error("Invalid domain submitted");
if (runtimeErrors.length || protocolErrors.length)
  throw Error(JSON.stringify({ runtimeErrors, protocolErrors }));
const result = {
  syntheticApis: true,
  joiBrowserLoaded: true,
  loginEmail: true,
  passwordLength: true,
  signupName: true,
  passwordConfirmation: true,
  confirmationNotSent: true,
  normalizedPayload: true,
  backendErrorPreserved: true,
  productPrice: true,
  settings: true,
  domain: true,
  invalidMutationsBlocked: true,
  runtimeErrors,
  protocolErrors,
};
await writeFile(
  projectRoot + "artifacts/form-validation-browser.json",
  JSON.stringify(result, null, 2),
);
console.log(JSON.stringify(result));
await send("Browser.close");
