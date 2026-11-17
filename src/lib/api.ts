let accessToken: string | null = null;
let refreshInFlight: Promise<void> | null = null;
export class ApiError extends Error {
  constructor(message: string, public status: number, public code?: string, public retryAfterSeconds?: number) { super(message); }
}
export function setAccessToken(token: string | null) { accessToken = token; }
function retryDelay(value: string | null): number | undefined {
  if (!value) return undefined;
  const seconds = Number(value);
  const delay = Number.isFinite(seconds) ? seconds : (Date.parse(value) - Date.now()) / 1000;
  return Number.isFinite(delay) ? Math.max(0, delay) : undefined;
}
async function read(response: Response) {
  const data = await response.json().catch(() => null);
  if (!response.ok || data?.success === false) throw new ApiError(typeof data?.error === "string" ? data.error : `Request failed (${response.status}). Please try again.`, response.status, typeof data?.code === "string" ? data.code : undefined, retryDelay(response.headers.get("Retry-After")));
  if (!data) throw new ApiError("The backend returned an invalid response.", 502);
  return data;
}
export async function refreshSession() {
  if (!refreshInFlight) refreshInFlight = (async () => {
    const data = await read(await fetch("/api/v1/auth/refresh-token", { method: "POST", credentials: "include", signal: AbortSignal.timeout(15000) }));
    accessToken = data.accessToken;
    if (!accessToken) throw new ApiError("Please sign in again.", 401);
  })().finally(() => { refreshInFlight = null; });
  return refreshInFlight;
}
async function request(path: string, init: RequestInit = {}, authenticated = true): Promise<Response> {
  async function send() {
    const headers = new Headers(init.headers);
    if (init.body && !(init.body instanceof FormData)) headers.set("Content-Type", "application/json");
    if (authenticated && accessToken) headers.set("Authorization", `Bearer ${accessToken}`);
    return fetch(`/api/v1${path}`, { ...init, signal: init.signal ?? AbortSignal.timeout(30000), headers, credentials: "include", cache: "no-store" });
  }
  let response = await send();
  if (response.status === 401 && authenticated) {
    try { await refreshSession(); } catch (error) {
      accessToken = null;
      if (error instanceof ApiError && error.status === 401 && typeof window !== "undefined") window.dispatchEvent(new Event("shopkit-signed-out"));
      throw error;
    }
    response = await send();
  }
  if (response.status === 401 && authenticated) {
    accessToken = null;
    if (typeof window !== "undefined") window.dispatchEvent(new Event("shopkit-signed-out"));
  }
  return response;
}
export async function api<T>(path: string, init: RequestInit = {}, authenticated = true): Promise<T> {
  return (await read(await request(path, init, authenticated))).data as T;
}
export const money = (value: number | string) => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(Number(value));
export type Product = { id: string; name: string; description: string | null; price: number | string; category: string | null; is_available: boolean; image_urls: string[] };
export type Order = { id: string; order_number: string; customer_name: string; customer_phone: string; delivery_address: string | null; status: string; total_amount: number | string; payment_status: string; createdAt: string; items: { product_name: string; quantity: number; subtotal: number | string }[] };
export type Tenant = { id: string; name: string; slug: string; custom_domain: string | null; subscription_plan: string; subscription_status: string; contact_email: string | null; address: string | null; whatsapp_number: string | null; business_type: string | null; primary_color: string; secondary_color: string };
export type Identity = { user: { name: string; email: string }; tenant: { name: string; slug: string } | null };
