import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';

async function client() {
  const source = readFileSync(new URL('../src/lib/api.ts', import.meta.url), 'utf8');
  const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } });
  return import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}#${Math.random()}`);
}
const json = (body, status = 200) => Response.json(body, { status });

test('expired concurrent requests share one refresh and retry with the root accessToken', async () => {
  const original = globalThis.fetch;
  const { api, setAccessToken } = await client();
  setAccessToken('expired');
  let refreshes = 0;
  globalThis.fetch = async (url, init) => {
    if (url.endsWith('/refresh-token')) {
      refreshes++;
      await new Promise(resolve => setTimeout(resolve, 10));
      return json({ success: true, accessToken: 'renewed', error: null });
    }
    assert.equal(init.credentials, 'include');
    if (init.headers.get('Authorization') === 'Bearer expired') return json({ error: 'Expired' }, 401);
    assert.equal(init.headers.get('Authorization'), 'Bearer renewed');
    return json({ success: true, data: [{ id: 'real-product' }] });
  };
  try {
    const results = await Promise.all([api('/products'), api('/products')]);
    assert.equal(refreshes, 1);
    assert.equal(results[0][0].id, 'real-product');
  } finally { globalThis.fetch = original; }
});

test('login sends JSON without a bearer token and unwraps the documented data envelope', async () => {
  const original = globalThis.fetch;
  const { api, setAccessToken } = await client();
  setAccessToken('other-session');
  globalThis.fetch = async (url, init) => {
    assert.equal(url, '/api/v1/auth/login');
    assert.equal(init.headers.get('Authorization'), null);
    assert.equal(init.headers.get('Content-Type'), 'application/json');
    assert.deepEqual(JSON.parse(init.body), { email: 'owner@example.com', password: 'example' });
    return json({ success: true, data: { accessToken: 'new-session' }, error: null });
  };
  try { assert.equal((await api('/auth/login', { method: 'POST', body: JSON.stringify({ email: 'owner@example.com', password: 'example' }) }, false)).accessToken, 'new-session'); }
  finally { globalThis.fetch = original; }
});

test('backend errors and non-JSON dependency failures remain actionable', async () => {
  const original = globalThis.fetch;
  const { api } = await client();
  try {
    globalThis.fetch = async () => json({ success: false, error: 'Current store ownership is required' }, 403);
    await assert.rejects(api('/products'), error => error.status === 403 && /ownership/.test(error.message));
    globalThis.fetch = async () => new Response('Unavailable', { status: 503 });
    await assert.rejects(api('/products'), error => error.status === 503 && /503/.test(error.message));
  } finally { globalThis.fetch = original; }
});

test('proxy preserves auth cookie path, authorization and status without forwarding cookie domains', async () => {
  const source = readFileSync(new URL('../src/app/api/v1/[...path]/route.ts', import.meta.url), 'utf8');
  const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } });
  const { POST } = await import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);
  const originalFetch = globalThis.fetch;
  const originalBase = process.env.BACKEND_API_URL;
  process.env.BACKEND_API_URL = 'http://backend.test:3000';
  globalThis.fetch = async (url, init) => {
    assert.equal(String(url), 'http://backend.test:3000/api/v1/auth/refresh-token');
    assert.equal(init.headers.get('cookie'), 'refreshToken=old');
    assert.equal(init.headers.get('authorization'), 'Bearer access');
    return new Response(JSON.stringify({ success: true, accessToken: 'rotated' }), {
      headers: { 'content-type': 'application/json', 'set-cookie': 'refreshToken=new; Domain=backend.test; Path=/api/v1/auth; HttpOnly; SameSite=Strict' },
    });
  };
  try {
    const request = new Request('http://frontend.test:3001/api/v1/auth/refresh-token', { method: 'POST', headers: { origin: 'http://frontend.test:3001', cookie: 'refreshToken=old', authorization: 'Bearer access' } });
    request.nextUrl = new URL(request.url);
    const response = await POST(request, { params: Promise.resolve({ path: ['auth', 'refresh-token'] }) });
    assert.equal(response.status, 200);
    assert.match(response.headers.get('set-cookie'), /Path=\/api\/v1\/auth; HttpOnly/);
    assert.doesNotMatch(response.headers.get('set-cookie'), /Domain=/);
    assert.equal((await response.json()).accessToken, 'rotated');
    const foreign = new Request(request.url, { method: 'POST', headers: { origin: 'https://foreign.test' } });
    foreign.nextUrl = new URL(foreign.url);
    assert.equal((await POST(foreign, { params: Promise.resolve({ path: ['auth', 'logout'] }) })).status, 403);
  } finally {
    globalThis.fetch = originalFetch;
    if (originalBase === undefined) delete process.env.BACKEND_API_URL;
    else process.env.BACKEND_API_URL = originalBase;
  }
});
