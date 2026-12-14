import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from 'bun:test';

import fs from 'fs/promises';
import path from 'path';
import { errorResponse } from './apiHelpers';
import { API_ROUTES } from './apiManifest';
import { SW_BYPASS_API_PREFIXES } from './constants';
import { PaperlessError, paperlessGet, paperlessJson, paperlessUpload } from './paperlessClient';
import { dispositionFileName, streamUpstream } from './paperlessStream';
import { PAPERLESS_API_PREFIX, PAPERLESS_ERROR, PAPERLESS_TOKEN_ENV, PAPERLESS_URL_ENV } from './paperlessConstants';
import { loadPaperlessNames, resetPaperlessNames, toPaperlessDocument } from './paperlessNames';
import { DocumentIdParams, DocumentListQuery, DocumentVariantParams, documentListSearch, nextPageNumber, UpstreamDocumentSchema, UpstreamPageSchema } from './paperlessSchemas';

const BASE = 'http://paperless.test:8010';
const TOKEN = 'secret-paperless-token-123';
const UPSTREAM_DETAIL = 'Traceback: internal upstream detail';

interface Call { url: URL; init: RequestInit }

/** A fake fetch that records every call and answers with `reply`. */
function fakeFetch(reply: (url: URL) => Response | Promise<Response>) {
  const calls: Call[] = [];
  const impl = ((input: URL, init: RequestInit) => {
    calls.push({ url: input, init });
    return Promise.resolve(reply(input));
  }) as unknown as typeof fetch;
  return { calls, impl };
}

/** Error status and body as the client sees them, via the shared errorResponse. */
async function failure(promise: Promise<unknown>): Promise<{ status: number; body: string }> {
  try {
    await promise;
  } catch (err) {
    const res = errorResponse(err);
    return { status: res.status, body: await res.text() };
  }

  throw new Error('expected a failure');
}

/** Whether a reply leaks the token or upstream detail. A function so its negative control can feed it a leak. */
function leaks(body: string): boolean {
  return body.includes(TOKEN) || body.includes(UPSTREAM_DETAIL) || body.includes(BASE);
}

/** Paperless routes the service worker would still cache. */
function uncoveredRoutes(paths: string[], prefixes: readonly string[]): string[] {
  return paths.filter((p) => p.startsWith(PAPERLESS_API_PREFIX) && !prefixes.some((prefix) => p.startsWith(prefix)));
}

describe('paperless client', () => {
  const originalRoot = process.env.NOTES_ROOT;
  const testRoot = path.join(process.cwd(), `.test-paperless-${String(Date.now())}`);

  beforeAll(async () => {
    await fs.mkdir(testRoot, { recursive: true });
    process.env.NOTES_ROOT = testRoot;
  });

  beforeEach(() => {
    process.env[PAPERLESS_URL_ENV] = `${BASE}/`;
    process.env[PAPERLESS_TOKEN_ENV] = TOKEN;
    resetPaperlessNames();
  });

  afterEach(() => {
    // Empty = unset for getPaperlessConfig; `delete` on a computed key is linted out.
    process.env[PAPERLESS_URL_ENV] = '';
    process.env[PAPERLESS_TOKEN_ENV] = '';
  });

  afterAll(async () => {
    // Pure passthrough: nothing may have been written under NOTES_ROOT.
    expect(await fs.readdir(testRoot)).toEqual([]);
    await fs.rm(testRoot, { recursive: true, force: true });
    if (originalRoot === undefined) {
      delete process.env.NOTES_ROOT;
    } else {
      process.env.NOTES_ROOT = originalRoot;
    }
  });

  test('builds the URL from base + path, sends the token, GET only, no cache, no redirects', async () => {
    const { calls, impl } = fakeFetch(() => new Response('{}'));
    await paperlessGet('/api/documents/7/', { search: { query: 'rechnung', page: undefined }, range: 'bytes=0-9', fetchImpl: impl });
    expect(calls[0].url.toString()).toBe(`${BASE}/api/documents/7/?query=rechnung`);
    expect(calls[0].init).toMatchObject({ method: 'GET', cache: 'no-store', redirect: 'error' });
    expect(calls[0].init.headers).toMatchObject({ Authorization: `Token ${TOKEN}`, Range: 'bytes=0-9', 'Accept-Encoding': 'identity' });
    expect(calls[0].init.body).toBeUndefined();
  });

  test('unconfigured → 503, without calling paperless', async () => {
    process.env[PAPERLESS_TOKEN_ENV] = '';
    const { calls, impl } = fakeFetch(() => new Response('{}'));
    expect(await failure(paperlessGet('/api/documents/', { fetchImpl: impl }))).toEqual({
      status: 503,
      body: JSON.stringify({ error: PAPERLESS_ERROR.OFF }),
    });
    expect(calls).toHaveLength(0);
  });

  test.each([
    ['unreachable', () => Promise.reject(new TypeError(`connect ECONNREFUSED ${BASE}`)), 502, PAPERLESS_ERROR.UNREACHABLE],
    ['401', () => new Response(UPSTREAM_DETAIL, { status: 401 }), 502, PAPERLESS_ERROR.TOKEN],
    ['403', () => new Response(UPSTREAM_DETAIL, { status: 403 }), 502, PAPERLESS_ERROR.TOKEN],
    ['404', () => new Response(UPSTREAM_DETAIL, { status: 404 }), 404, PAPERLESS_ERROR.NOT_FOUND],
    ['500', () => new Response(UPSTREAM_DETAIL, { status: 500 }), 502, PAPERLESS_ERROR.UPSTREAM],
  ] as const)('upstream %s maps to a fixed message that leaks nothing', async (_name, reply, status, message) => {
    const { impl } = fakeFetch(reply);
    const result = await failure(paperlessGet('/api/documents/1/', { fetchImpl: impl }));
    expect(result).toEqual({ status, body: JSON.stringify({ error: message }) });
    expect(leaks(result.body)).toBe(false);
  });

  test('a list page past the end is a 404 that says so, not "Document not found"', async () => {
    const { impl } = fakeFetch(() => new Response(UPSTREAM_DETAIL, { status: 404 }));
    const result = await failure(paperlessGet('/api/documents/', { notFoundMessage: PAPERLESS_ERROR.PAGE_NOT_FOUND, fetchImpl: impl }));
    expect(result).toEqual({ status: 404, body: JSON.stringify({ error: PAPERLESS_ERROR.PAGE_NOT_FOUND }) });
  });

  test('negative control: the leak check catches an echoed upstream body', () => {
    expect(leaks(JSON.stringify({ error: `${UPSTREAM_DETAIL} at ${BASE}` }))).toBe(true);
    expect(leaks(JSON.stringify({ error: `Authorization: Token ${TOKEN}` }))).toBe(true);
  });

  test('a JSON body that stalls after the headers is cut off by the timeout (502), not awaited forever', async () => {
    // Like real fetch: headers arrive at once, the body never does, and an abort errors the stream.
    const impl = ((_url: URL, init: RequestInit) => {
      const body = new ReadableStream({
        start(controller) {
          init.signal?.addEventListener('abort', () => {
            controller.error(new DOMException('aborted', 'AbortError'));
          });
        },
      });
      return Promise.resolve(new Response(body, { headers: { 'Content-Type': 'application/json' } }));
    }) as unknown as typeof fetch;
    const result = await failure(paperlessJson('/api/documents/', UpstreamPageSchema, { fetchImpl: impl, timeoutMs: 50 }));
    expect(result.status).toBe(502);
  });

  test('a body that breaks the upstream schema is a 502, not a 500', async () => {
    const { impl } = fakeFetch(() => Response.json({ results: 'nope' }));
    expect((await failure(paperlessJson('/api/documents/', UpstreamPageSchema, { fetchImpl: impl }))).status).toBe(502);
  });

  test('206 streams through with an allowlist of headers; Content-Disposition is rebuilt', async () => {
    const { impl } = fakeFetch(() => new Response('0123456789', {
      status: 206,
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Length': '10',
        'Content-Range': 'bytes 0-9/100',
        'Accept-Ranges': 'bytes',
        'Content-Disposition': 'attachment; filename="scan \\"1\\".pdf"; filename*=utf-8\'\'Rechnung%20M%C3%A4rz.pdf',
        'Set-Cookie': 'sessionid=upstream',
        Server: 'gunicorn',
      },
    }));
    const res = streamUpstream(await paperlessGet('/api/documents/1/preview/', { range: 'bytes=0-9', fetchImpl: impl }), { inline: true, fallbackName: 'document-1' });
    expect(res.status).toBe(206);
    expect(await res.text()).toBe('0123456789');
    expect(res.headers.get('Content-Range')).toBe('bytes 0-9/100');
    expect(res.headers.get('Accept-Ranges')).toBe('bytes');
    expect(res.headers.get('Content-Type')).toBe('application/pdf');
    expect(res.headers.get('X-Content-Type-Options')).toBe('nosniff');
    expect(res.headers.get('Content-Disposition')).toBe('inline; filename="Rechnung März.pdf"; filename*=UTF-8\'\'Rechnung%20M%C3%A4rz.pdf');
    expect(res.headers.get('Set-Cookie')).toBeNull();
    expect(res.headers.get('Server')).toBeNull();
  });

  test('416 passes through instead of becoming an error', async () => {
    const { impl } = fakeFetch(() => new Response(null, { status: 416, headers: { 'Content-Range': 'bytes */100' } }));
    const res = streamUpstream(await paperlessGet('/api/documents/1/download/', { range: 'bytes=500-', fetchImpl: impl }), { inline: false, fallbackName: 'document-1' });
    expect(res.status).toBe(416);
    expect(res.headers.get('Content-Range')).toBe('bytes */100');
  });

  test.each([
    ['text/html; charset=utf-8', 'evil.html'],
    ['image/svg+xml', 'evil.svg'],
  ])('upstream %s is never served inline on the notizen origin', async (type, name) => {
    const { impl } = fakeFetch(() => new Response('<script>alert(1)</script>', {
      headers: { 'Content-Type': type, 'Content-Disposition': `inline; filename="${name}"` },
    }));
    const res = streamUpstream(await paperlessGet('/api/documents/1/preview/', { fetchImpl: impl }), { inline: true, fallbackName: 'document-1' });
    expect(res.headers.get('Content-Disposition')).toStartWith('attachment;');
    expect(res.headers.get('X-Content-Type-Options')).toBe('nosniff');
  });

  test('a download without an upstream file name still gets an attachment disposition', async () => {
    const { impl } = fakeFetch(() => new Response('x', { headers: { 'Content-Type': 'application/pdf' } }));
    const res = streamUpstream(await paperlessGet('/api/documents/7/download/', { fetchImpl: impl }), { inline: false, fallbackName: 'document-7' });
    expect(res.headers.get('Content-Disposition')).toBe('attachment; filename="document-7"; filename*=UTF-8\'\'document-7');
  });

  test('a quoted file name keeps its semicolon and extension', () => {
    expect(dispositionFileName('attachment; filename="Vertrag; Kopie.pdf"')).toBe('Vertrag; Kopie.pdf');
    expect(dispositionFileName('attachment; filename=plain.pdf; size=3')).toBe('plain.pdf');
  });

  test('a file name beyond Latin-1 streams instead of failing the reply', async () => {
    const { impl } = fakeFetch(() => new Response('x', {
      headers: { 'Content-Type': 'application/pdf', 'Content-Disposition': "inline; filename*=utf-8''Rechnung%20%E2%80%93%20M%C3%A4rz.pdf" },
    }));
    const res = streamUpstream(await paperlessGet('/api/documents/1/preview/', { fetchImpl: impl }), { inline: true, fallbackName: 'document-1' });
    expect(res.headers.get('Content-Disposition')).toContain("filename*=UTF-8''Rechnung%20%E2%80%93%20M%C3%A4rz.pdf");
  });

  test('a file name decoded from a real fetch reply streams through (Bun 1.3.9 rejected it)', async () => {
    // Only a header that went through fetch reproduces it — a `new Response` with literal headers does not.
    const name = 'Hamburg – Behörde für Inneres.pdf';
    const upstream = Bun.serve({
      port: 0,
      fetch: () => new Response('x', {
        headers: { 'Content-Type': 'application/pdf', 'Content-Disposition': `inline; filename*=utf-8''${encodeURIComponent(name)}` },
      }),
    });
    try {
      const res = streamUpstream(await fetch(upstream.url), { inline: true, fallbackName: 'document-1' });
      expect(res.headers.get('Content-Disposition')).toBe(`inline; filename="Hamburg _ Behörde für Inneres.pdf"; filename*=UTF-8''${encodeURIComponent(name)}`);
      await res.text();
    } finally {
      await upstream.stop(true);
    }
  });

  test('a name list that answers 404 leaves names unresolved instead of failing documents', async () => {
    const original = globalThis.fetch;
    globalThis.fetch = (() => Promise.resolve(new Response('nope', { status: 404 }))) as unknown as typeof fetch;
    try {
      const names = await loadPaperlessNames();
      expect(names.tags.size + names.correspondents.size + names.document_types.size).toBe(0);
    } finally {
      globalThis.fetch = original;
    }
  });

  test('dispositionFileName reads plain and RFC 5987 names', () => {
    expect(dispositionFileName('attachment; filename="a.pdf"')).toBe('a.pdf');
    expect(dispositionFileName('attachment; filename*=UTF-8\'\'%C3%A4.pdf')).toBe('ä.pdf');
    expect(dispositionFileName(null)).toBeNull();
  });

  test('ids must be positive integers, variants a known name', () => {
    expect(DocumentIdParams.parse({ id: '42' })).toEqual({ id: 42 });
    for (const id of ['abc', '0', '-1', '1.5', '1/../2', '1%2F2', '1?x=y', '']) {
      expect({ id, ok: DocumentIdParams.safeParse({ id }).success }).toEqual({ id, ok: false });
    }

    expect(DocumentVariantParams.safeParse({ id: '1', variant: 'notes' }).success).toBe(false);
  });

  test('next is a page number, never the upstream URL', () => {
    expect(nextPageNumber(`${BASE}/api/documents/?page=3&query=x`)).toBe(3);
    expect(nextPageNumber('/api/documents/?page=2')).toBe(2);
    expect(nextPageNumber(null)).toBeNull();
  });

  test('the list search maps text to substring and query to full-text; only the plain list is most recently added first', () => {
    expect(documentListSearch({ text: ' condir ' })).toEqual({ query: undefined, text: 'condir', ordering: undefined });
    expect(documentListSearch({ query: 'condir*' })).toEqual({ query: 'condir*', text: undefined, ordering: undefined });
    expect(documentListSearch({ query: '  ', text: '' })).toEqual({ query: undefined, text: undefined, ordering: '-added' });
  });

  test('query and text are mutually exclusive; a blank one does not count', () => {
    expect(DocumentListQuery.safeParse({ query: 'a', text: 'b' }).success).toBe(false);
    expect(DocumentListQuery.safeParse({ query: ' ', text: 'b' }).success).toBe(true);
    expect(DocumentListQuery.safeParse({ text: 'b' }).success).toBe(true);
  });

  test('replies are built field by field: extra upstream fields never pass through', async () => {
    const original = globalThis.fetch;
    globalThis.fetch = ((input: URL) => {
      const kind = input.pathname.split('/')[2];
      return Promise.resolve(Response.json({ results: [{ id: 1, name: `${kind}-1` }] }));
    }) as unknown as typeof fetch;
    try {
      const doc = UpstreamDocumentSchema.parse({
        id: 5, title: 'Scan', created: '2026-01-02', tags: [1, 9], correspondent: 1, document_type: null,
        owner: 3, permissions: { view: [] }, notes: ['private'],
      });
      const reply = toPaperlessDocument(doc, await loadPaperlessNames());
      expect(reply).toEqual({
        id: 5, title: 'Scan', originalFileName: null, created: '2026-01-02', pageCount: null,
        correspondent: 'correspondents-1', documentType: null, tags: [{ id: 1, name: 'tags-1' }, { id: 9, name: '#9' }],
      });
    } finally {
      globalThis.fetch = original;
    }
  });

  test('every paperless route bypasses the service worker', () => {
    expect(uncoveredRoutes(Object.keys(API_ROUTES), SW_BYPASS_API_PREFIXES)).toEqual([]);
    expect(Object.keys(API_ROUTES).some((p) => p.startsWith(PAPERLESS_API_PREFIX))).toBe(true);
    // Negative control: without the prefix in the bypass list, every route is reported.
    expect(uncoveredRoutes(['/api/paperless/documents'], ['/api/trash'])).toEqual(['/api/paperless/documents']);
  });

  test('PaperlessError keeps its status through errorResponse', () => {
    expect(errorResponse(new PaperlessError(404, PAPERLESS_ERROR.NOT_FOUND)).status).toBe(404);
  });

  const TASK = 'b7f0c9e2-1d3a-4f5e-8a6b-0c1d2e3f4a5b';
  const scan = () => new File(['%PDF-1.4'], 'HUK Rechnung.pdf', { type: 'application/pdf' });

  test('upload POSTs exactly one document field to post_document/ and returns the task', async () => {
    const { calls, impl } = fakeFetch(() => Response.json(TASK));
    expect(await paperlessUpload(scan(), { fetchImpl: impl })).toBe(TASK);
    expect(calls[0].url.toString()).toBe(`${BASE}/api/documents/post_document/`);
    expect(calls[0].init).toMatchObject({ method: 'POST', cache: 'no-store', redirect: 'error' });
    expect(calls[0].init.headers).toMatchObject({ Authorization: `Token ${TOKEN}` });
    const body = calls[0].init.body as FormData;
    expect([...body.keys()]).toEqual(['document']);
    expect((body.get('document') as File).name).toBe('HUK Rechnung.pdf');
  });

  test('upload while unconfigured → 503, without calling paperless', async () => {
    process.env[PAPERLESS_URL_ENV] = '';
    const { calls, impl } = fakeFetch(() => Response.json(TASK));
    expect((await failure(paperlessUpload(scan(), { fetchImpl: impl }))).status).toBe(503);
    expect(calls).toHaveLength(0);
  });

  test.each([
    ['400', () => new Response(UPSTREAM_DETAIL, { status: 400 }), 400, PAPERLESS_ERROR.UNSUPPORTED_FILE],
    ['403', () => new Response(UPSTREAM_DETAIL, { status: 403 }), 502, PAPERLESS_ERROR.TOKEN],
    ['404', () => new Response(UPSTREAM_DETAIL, { status: 404 }), 502, PAPERLESS_ERROR.UPSTREAM],
    ['unreachable', () => Promise.reject(new TypeError(`connect ECONNREFUSED ${BASE}`)), 502, PAPERLESS_ERROR.UNREACHABLE],
    ['non-string body', () => Response.json({ detail: UPSTREAM_DETAIL }), 502, PAPERLESS_ERROR.UPSTREAM],
    ['non-JSON body', () => new Response(UPSTREAM_DETAIL), 502, PAPERLESS_ERROR.UPSTREAM],
  ] as const)('upload: upstream %s maps to a fixed message that leaks nothing', async (_name, reply, status, message) => {
    const { impl } = fakeFetch(reply);
    const result = await failure(paperlessUpload(scan(), { fetchImpl: impl }));
    expect(result).toEqual({ status, body: JSON.stringify({ error: message }) });
    expect(leaks(result.body)).toBe(false);
  });
});
