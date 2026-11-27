import { describe, expect, test } from 'bun:test';

import { NextRequest } from 'next/server';
import { z } from 'zod';
import { route } from './apiRoute';
import { ExpectedVersionHeaders } from './apiSchemas';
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
