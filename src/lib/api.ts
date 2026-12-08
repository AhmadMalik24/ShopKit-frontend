import type { Subscription } from "./billing";

let accessToken: string | null = null;
let refreshInFlight: Promise<void> | null = null;
let sessionVersion = 0;
let sessionSnapshot: SessionSnapshot | null = null;
let identityInFlight: Promise<SessionSnapshot> | null = null;
const REFRESH_COOLDOWN_KEY = "shopkit-refresh-retry-at";
let refreshRetryAt = 0;
function refreshCooldown(value?: number) {
  if (value !== undefined) refreshRetryAt = value;
  try {
    if (value === undefined) refreshRetryAt = Number(window.sessionStorage.getItem(REFRESH_COOLDOWN_KEY)) || refreshRetryAt;
    else if (value) window.sessionStorage.setItem(REFRESH_COOLDOWN_KEY, String(value));
    else window.sessionStorage.removeItem(REFRESH_COOLDOWN_KEY);
  } catch { /* In-memory cooldown still protects this page. */ }
  return Math.max(0, Math.ceil((refreshRetryAt - Date.now()) / 1000));
}
export const SESSION_FRESH_MS = 60_000;
export type SessionSnapshot = { identity: Identity; checkedAt: number; version: number };
function assertSession(version: number) {
  if (version !== sessionVersion) throw new DOMException("The session changed.", "AbortError");
}
export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
    public code?: string,
    public retryAfterSeconds?: number,
  ) {
    super(message);
  }
}
function invalidateSession() {
  sessionVersion++;
  accessToken = null;
  sessionSnapshot = null;
  identityInFlight = null;
  refreshInFlight = null;
  if (typeof window !== "undefined") window.dispatchEvent(new Event("shopkit-signed-out"));
}
export function setAccessToken(token: string | null) {
  if (token === null) invalidateSession();
  else accessToken = token;
}
export function establishSession(token: string, identity: Identity) {
  refreshCooldown(0);
  sessionVersion++;
  accessToken = token;
  identityInFlight = null;
  refreshInFlight = null;
  sessionSnapshot = { identity, checkedAt: Date.now(), version: sessionVersion };
}
export function getCachedSession(requireFresh = true): SessionSnapshot | null {
  return accessToken && sessionSnapshot && (!requireFresh || Date.now() - sessionSnapshot.checkedAt < SESSION_FRESH_MS) ? sessionSnapshot : null;
}
export function updateSessionSubscription(subscription: Subscription) {
  if (!sessionSnapshot?.identity.tenant) return;
  sessionSnapshot = { ...sessionSnapshot, identity: { ...sessionSnapshot.identity, tenant: { ...sessionSnapshot.identity.tenant, subscription } } };
}
export function loadSession(): Promise<SessionSnapshot> {
  const cached = getCachedSession();
  if (cached) return Promise.resolve(cached);
  if (identityInFlight) return identityInFlight;
  const version = sessionVersion;
  const pending = api<Identity>("/auth/me").then(identity => {
    assertSession(version);
    const snapshot = { identity, checkedAt: Date.now(), version };
    sessionSnapshot = snapshot;
    return snapshot;
  }).finally(() => { if (identityInFlight === pending) identityInFlight = null; });
  identityInFlight = pending;
  return pending;
}
function retryDelay(value: string | null): number | undefined {
  if (!value) return undefined;
  const seconds = Number(value);
  const delay = Number.isFinite(seconds)
    ? seconds
    : (Date.parse(value) - Date.now()) / 1000;
  return Number.isFinite(delay) ? Math.max(0, delay) : undefined;
}
async function read(response: Response) {
  const data = await response.json().catch(() => null);
  if (!response.ok || data?.success === false)
    throw new ApiError(
      typeof data?.error === "string"
        ? data.error
        : `Request failed (${response.status}). Please try again.`,
      response.status,
      typeof data?.code === "string" ? data.code : undefined,
      retryDelay(response.headers.get("Retry-After")),
    );
  if (!data)
    throw new ApiError("The backend returned an invalid response.", 502);
  return data;
}
export function refreshSession(): Promise<void> {
  if (refreshInFlight) return refreshInFlight;
  const wait = refreshCooldown();
  if (wait) return Promise.reject(new ApiError("Too many token refresh requests. Please wait before trying again.", 429, "refresh_rate_limited", wait));
  const version = sessionVersion;
  const pending = (async () => {
    const data = await read(await fetch("/api/v1/auth/refresh-token", {
      method: "POST", credentials: "include", signal: AbortSignal.timeout(15000),
    }));
    assertSession(version);
    if (!data.accessToken) throw new ApiError("Please sign in again.", 401);
    accessToken = data.accessToken;
    refreshCooldown(0);
  })().catch(error => {
    assertSession(version);
    if (error instanceof ApiError && error.status === 429) {
      const delay = Math.max(1, error.retryAfterSeconds ?? 60);
      refreshCooldown(Date.now() + delay * 1000);
      error.retryAfterSeconds = delay;
    }
    throw error;
  }).finally(() => { if (refreshInFlight === pending) refreshInFlight = null; });
  refreshInFlight = pending;
  return pending;
}
async function request(path: string, init: RequestInit = {}, authenticated = true): Promise<Response> {
  const version = sessionVersion;
  let usedToken: string | null = null;
  async function refresh() {
    try { await refreshSession(); }
    catch (error) {
      assertSession(version);
      if (error instanceof ApiError && error.status === 401) invalidateSession();
      else accessToken = null;
      throw error;
    }
  }
  async function send() {
    if (authenticated) assertSession(version);
    const headers = new Headers(init.headers);
    if (init.body && !(init.body instanceof FormData)) headers.set("Content-Type", "application/json");
    usedToken = accessToken;
    if (authenticated && usedToken) headers.set("Authorization", `Bearer ${usedToken}`);
    return fetch(`/api/v1${path}`, {
      ...init, signal: init.signal ?? AbortSignal.timeout(30000), headers,
      credentials: "include", cache: "no-store",
    });
  }
  init.signal?.throwIfAborted();
  // On reload obtain a token first, instead of sending a predictable failing request.
  if (authenticated && !accessToken) await refresh();
  let response = await send();
  if (authenticated) assertSession(version);
  if (response.status === 401 && authenticated) {
    // Another request may already have refreshed the token while this one waited.
    if (!accessToken || accessToken === usedToken) await refresh();
    response = await send();
    assertSession(version);
  }
  if (response.status === 401 && authenticated) invalidateSession();
  if (response.status === 403 && authenticated && typeof window !== "undefined") window.dispatchEvent(new Event("shopkit-access-changed"));
  return response;
}
async function apiResponse(path: string, init: RequestInit = {}, authenticated = true) {
  const version = sessionVersion;
  const response = await read(await request(path, init, authenticated));
  const { data } = response;
  if (authenticated || path === "/auth/logout") assertSession(version);
  // Keep the shared store identity consistent with successful settings/domain edits.
  if (sessionSnapshot?.identity.tenant && path.startsWith("/tenants/me") && init.method && !["GET", "HEAD"].includes(init.method.toUpperCase())
    && typeof data?.name === "string" && typeof data?.slug === "string"
    && (!sessionSnapshot.identity.tenant.id || data.id === sessionSnapshot.identity.tenant.id)) {
    sessionSnapshot = { ...sessionSnapshot, identity: { ...sessionSnapshot.identity, tenant: { ...sessionSnapshot.identity.tenant, name: data.name, slug: data.slug } } };
    if (typeof window !== "undefined") window.dispatchEvent(new Event("shopkit-session-updated"));
  }
  return response;
}
export async function api<T>(path: string, init: RequestInit = {}, authenticated = true): Promise<T> {
  return (await apiResponse(path, init, authenticated)).data as T;
}
export type Pagination = { limit: number; offset: number; count: number; hasMore: boolean; nextOffset: number | null };
export type Page<T> = { items: T[]; pagination: Pagination };
export async function apiPage<T>(path: string, init: RequestInit = {}): Promise<Page<T>> {
  const { data, pagination: page } = await apiResponse(path, init);
  if (!Array.isArray(data) || !page || !Number.isSafeInteger(page.limit) || page.limit < 1 || page.limit > 100
    || !Number.isSafeInteger(page.offset) || page.offset < 0 || page.count !== data.length || data.length > page.limit
    || typeof page.hasMore !== "boolean"
    || (page.hasMore ? !data.length || page.nextOffset !== page.offset + data.length : page.nextOffset !== null)) {
    throw new ApiError("The backend returned an invalid paginated response. Please refresh and try again.", 502, "invalid_pagination_response");
  }
  return { items: data as T[], pagination: page };
}
const usdFormatter = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
export const money = (value: number | string) => usdFormatter.format(Number(value));
export type Product = {
  stock?: number | null;
  id: string;
  name: string;
  description: string | null;
  price: number | string;
  category: string | null;
  is_available: boolean;
  image_urls: string[];
};
export type Order = {
  id: string;
  order_number: string;
  customer_name: string;
  customer_phone: string;
  delivery_address: string | null;
  status: string;
  total_amount: number | string;
  payment_status: string;
  createdAt: string;
  items: {
    product_name: string;
    quantity: number;
    subtotal: number | string;
  }[];
};
export type Tenant = {
  id: string;
  name: string;
  slug: string;
  custom_domain: string | null;
  subscription_plan: string;
  subscription_status: string;
  contact_email: string | null;
  address: string | null;
  whatsapp_number: string | null;
  business_type: string | null;
  primary_color: string;
  secondary_color: string;
};
export type Identity = {
  user: { id?: string; name: string; email: string };
  tenant: { id?: string; name: string; slug: string; subscription?: Subscription } | null;
};
