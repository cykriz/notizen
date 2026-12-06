import { describe, expect, test } from 'bun:test';

import { NextRequest } from 'next/server';
import { z } from 'zod';
import { rawRoute, route } from './apiRoute';
import { API_VERSION } from './apiKeyConstants';
import { EtagHeaders, ExpectedVersionHeaders } from './apiSchemas';
import { ErrorSchema } from './entitySchemas';

// route() on `access: 'public'` contracts, so no session is needed. The
// expect-error directives below are the compile-time negative controls: if route() ever
// stopped rejecting a wrong shape or an undeclared status, `bun run typecheck`
// would fail on the now-unused directive.

const Item = z.strictObject({ id: z.string(), n: z.number() });

const echo = route({
  access: 'public',
  summary: 'test',
  params: z.object({ id: z.string().min(3) }),
  headers: ExpectedVersionHeaders,
  responses: { 200: Item, 409: ErrorSchema },
}, ({ params, headers, reply }) => {
  const expected = headers['X-Expected-UpdatedAt'];
  return expected === undefined ? reply(200, { id: params.id, n: 1 }) : reply(409, { error: expected });
});

// A handler that lies at run time (the cast stands in for an untyped data source).
function drifting(body: unknown) {
  return route({ access: 'public', summary: 'drift', responses: { 200: Item } }, ({ reply }) =>
    reply(200, body as z.input<typeof Item>));
}

function call(handler: typeof echo, id: string, headers: Record<string, string> = {}): Promise<Response> {
  return handler(new NextRequest('http://localhost/api/x', { headers }), { params: Promise.resolve({ id }) });
}

describe('route()', () => {
  test('a valid reply is sent unchanged', async () => {
    const res = await call(echo, 'abc');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ id: 'abc', n: 1 });
  });

  test('invalid params answer 400', async () => {
    expect((await call(echo, 'x')).status).toBe(400);
  });

  test('a declared header is read case-insensitively', async () => {
    const res = await call(echo, 'abc', { 'x-expected-updatedat': '2000-01-01' });
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: '2000-01-01' });
  });

  test('a body that breaks its schema answers 500', async () => {
    const original = console.error;
    console.error = () => undefined;
    try {
      const wrongType = drifting({ id: 'a', n: 'one' });
      const extraField = drifting({ id: 'a', n: 1, secret: 'x' });
      expect((await wrongType(new NextRequest('http://localhost/x'), { params: Promise.resolve({}) })).status).toBe(500);
      expect((await extraField(new NextRequest('http://localhost/x'), { params: Promise.resolve({}) })).status).toBe(500);
    } finally {
      console.error = original;
    }
  });

  test('malformed JSON answers 400, not 500', async () => {
    const withBody = route({ access: 'public', summary: 'b', body: Item, responses: { 200: Item } }, ({ body, reply }) =>
      reply(200, body));
    const req = new NextRequest('http://localhost/x', { method: 'POST', body: '{nope' });
    expect((await withBody(req, { params: Promise.resolve({}) })).status).toBe(400);
  });

  test('rawRoute() validates its declared query (400) and hands it over typed', async () => {
    const file = rawRoute({
      access: 'public',
      summary: 'raw query',
      query: z.object({ original: z.enum(['true', 'false']).optional() }),
      responses: { 200: { contentType: 'text/plain', description: 'echo' } },
    }, ({ query }) => {
      const original: 'true' | 'false' | undefined = query.original;
      // @ts-expect-error — an undeclared query field must not compile
      void query.other;
      return Promise.resolve(new Response(original ?? 'none'));
    });
    const call = (qs: string) => file(new NextRequest(`http://localhost/x${qs}`), { params: Promise.resolve({}) });
    expect(await (await call('?original=true')).text()).toBe('true');
    expect(await (await call('')).text()).toBe('none');
    expect((await call('?original=yes')).status).toBe(400);
  });

  test('compile-time controls', () => {
    route({ access: 'public', summary: 'shape', responses: { 200: Item } }, ({ reply }) =>
      // @ts-expect-error — wrong response shape must not compile
      reply(200, { id: 1 }));
    route({ access: 'public', summary: 'status', responses: { 200: Item } }, ({ reply }) =>
      // @ts-expect-error — an undeclared status must not compile
      reply(404, { error: 'x' }));
    route({ access: 'public', summary: 'extra', responses: { 200: Item } }, ({ reply }) =>
      // @ts-expect-error — an undeclared field must not compile
      reply(200, { id: 'a', n: 1, secret: 'x' }));
  });
});

describe('conditional GET (If-None-Match declared)', () => {
  const tagged = route({ access: 'public', summary: 'etag', headers: EtagHeaders, responses: { 200: Item } }, ({ reply }) =>
    reply(200, { id: 'a', n: 1 }));
  const text = rawRoute({
    access: 'public',
    summary: 'etag text',
    headers: EtagHeaders,
    responses: { 200: { contentType: 'text/plain', description: 't' } },
  }, () => Promise.resolve(new Response('plain')));
  const get = (handler: typeof tagged, headers: Record<string, string> = {}) =>
    handler(new NextRequest('http://localhost/x', { headers }), { params: Promise.resolve({}) });

  for (const [name, handler] of [['route()', tagged], ['rawRoute()', text]] as const) {
    test(`${name}: 200 with ETag, then 304 for the same tag`, async () => {
      const first = await get(handler);
      const tag = first.headers.get('ETag') ?? '';
      expect(first.status).toBe(200);
      expect(tag.startsWith(`"v${API_VERSION}-`)).toBe(true);
      const again = await get(handler, { 'if-none-match': tag });
      expect(again.status).toBe(304);
      expect(await again.text()).toBe('');
      expect((await get(handler, { 'If-None-Match': '"v1-0000000000000000"' })).status).toBe(200);
    });
  }

  test('negative control — without the declared header there is no ETag and no 304', async () => {
    const plain = route({ access: 'public', summary: 'no etag', responses: { 200: Item } }, ({ reply }) => reply(200, { id: 'a', n: 1 }));
    const res = await get(plain, { 'If-None-Match': '*' });
    expect(res.status).toBe(200);
    expect(res.headers.get('ETag')).toBeNull();
  });
});

describe('project (narrowing after validation)', () => {
  const Row = z.strictObject({ id: z.string(), n: z.number() });
  const list = (rows: unknown[]) => route({
    access: 'public',
    summary: 'project',
    query: z.object({ only: z.string().optional() }),
    responses: { 200: z.array(Row) },
    project: (body, query) => (query.only === undefined ? body : (body as { id: string }[]).map(({ id }) => ({ id }))),
  }, ({ reply }) => reply(200, rows as z.input<typeof Row>[]));
  const get = (handler: ReturnType<typeof list>, qs = '') => handler(new NextRequest(`http://localhost/x${qs}`), { params: Promise.resolve({}) });

  test('the projected reply is sent; without the parameter the body is unchanged', async () => {
    const handler = list([{ id: 'a', n: 1 }]);
    expect(await (await get(handler, '?only=id')).json()).toEqual([{ id: 'a' }]);
    expect(await (await get(handler)).json()).toEqual([{ id: 'a', n: 1 }]);
  });

  test('negative control — the full body is still validated before projecting', async () => {
    const original = console.error;
    console.error = () => undefined;
    try {
      expect((await get(list([{ id: 'a' }]), '?only=id')).status).toBe(500);
    } finally {
      console.error = original;
    }
  });
});
