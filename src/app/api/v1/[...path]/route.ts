import { NextRequest } from "next/server";
import { ipAddress } from "@vercel/functions";
import { isIP } from "node:net";
export const runtime = "nodejs";
// Keep backend cookies on their documented /api/v1/auth path and avoid browser CORS.
async function proxy(
  request: NextRequest,
  context: { params: Promise<{ path: string[] }> },
) {
  const { path } = await context.params;
  const base = process.env.BACKEND_API_URL || "http://localhost:3000";
  const target = new URL(
    `/api/v1/${path.map(encodeURIComponent).join("/")}`,
    base,
  );
  target.search = request.nextUrl.search;
  if (
    process.env.VERCEL === "1" &&
    (target.protocol !== "https:" || target.username || target.password)
  ) {
    return Response.json(
      {
        success: false,
        error: "Invalid production backend configuration.",
      },
      { status: 503 },
    );
  }
  if (target.origin === request.nextUrl.origin) {
    return Response.json(
      {
        success: false,
        error:
          "BACKEND_API_URL must point to the backend, on a different port from this frontend.",
      },
      { status: 503 },
    );
  }
  if (request.method !== "GET" && request.method !== "HEAD") {
    const origin = request.headers.get("origin");
    if (origin && origin !== request.nextUrl.origin)
      return Response.json(
        { error: "Invalid request origin." },
        { status: 403 },
      );
  }
  const headers = new Headers();
  for (const key of [
    "content-type",
    "authorization",
    "cookie",
    "idempotency-key",
    "x-checkout-token",
    "x-tenant-id",
    "x-tenant-slug",
    "x-tenant-domain",
  ]) {
    const value = request.headers.get(key);
    if (value) headers.set(key, value);
  }
  if (process.env.VERCEL === "1") {
    const proxySecret = process.env.INTERNAL_PROXY_SECRET;
    const clientIp = ipAddress(request);

    if (
      !proxySecret ||
      !/^[a-f0-9]{64}$/.test(proxySecret) ||
      !clientIp ||
      isIP(clientIp) === 0
    ) {
      return Response.json(
        {
          success: false,
          error: "Proxy identity configuration unavailable.",
        },
        { status: 503 },
      );
    }

    headers.set("X-ShopKit-Client-IP", clientIp);
    headers.set("X-ShopKit-Proxy-Secret", proxySecret);
  }
  try {
    const upstream = await fetch(target, {
      method: request.method,
      headers,
      cache: "no-store",
      redirect: "manual",
      body: ["GET", "HEAD"].includes(request.method)
        ? undefined
        : await request.arrayBuffer(),
      signal: AbortSignal.timeout(30000),
    });
    const responseHeaders = new Headers({ "Cache-Control": "no-store" });
    for (const key of [
      "content-type",
      "retry-after",
      "ratelimit",
      "ratelimit-policy",
      "content-disposition",
      "x-content-type-options",
    ]) {
      const value = upstream.headers.get(key);
      if (value) responseHeaders.set(key, value);
    }
    for (const cookie of upstream.headers.getSetCookie()) {
      responseHeaders.append(
        "set-cookie",
        cookie.replace(/;\s*Domain=[^;]+/gi, ""),
      );
    }
    return new Response(upstream.body, {
      status: upstream.status,
      headers: responseHeaders,
    });
  } catch {
    return Response.json(
      {
        success: false,
        error:
          "The backend is unavailable. Check BACKEND_API_URL and that the backend is running.",
      },
      { status: 502 },
    );
  }
}

export {
  proxy as GET,
  proxy as POST,
  proxy as PUT,
  proxy as PATCH,
  proxy as DELETE,
};
