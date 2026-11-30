import { NextResponse } from 'next/server';
import type { z } from 'zod';
import { contentDisposition } from './contentDisposition';
import { isInlineSafeMime } from './mediaTypes';
import { PAPERLESS_ERROR, PAPERLESS_TIMEOUT_MS, PAPERLESS_TOKEN_ENV, PAPERLESS_URL_ENV } from './paperlessConstants';

// The only module that knows the paperless URL and token. Read-only by construction:
// paperlessGet has no method or body parameter. Every failure becomes a
// PaperlessError with a fixed message — errorResponse (lib/apiHelpers.ts) echoes
// err.message, so no upstream detail, URL or token can reach a response.

export class PaperlessError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
    this.name = 'PaperlessError';
  }
}

interface PaperlessConfig {
  baseUrl: string;
  token: string;
}

/** URL and token from the env, or null while the feature is off (either one unset). */
function getPaperlessConfig(): PaperlessConfig | null {
  const baseUrl = (process.env[PAPERLESS_URL_ENV] ?? '').trim().replace(/\/+$/, '');
  const token = (process.env[PAPERLESS_TOKEN_ENV] ?? '').trim();
  return baseUrl === '' || token === '' ? null : { baseUrl, token };
}

/** Whether the "Dokumente" view is offered. A boolean only — the config stays on the server. */
export function isPaperlessEnabled(): boolean {
  return getPaperlessConfig() !== null;
}

export interface GetOptions {
  search?: Record<string, string | undefined>;
  range?: string;
  // Aborts the whole exchange, body included (paperlessJson); the built-in timeout ends at the headers.
  signal?: AbortSignal;
  timeoutMs?: number;
  // What an upstream 404 means for this call (a list answers 404 for a page past the end).
  notFoundMessage?: string;
  fetchImpl?: typeof fetch;
}

function upstreamError(status: number, notFoundMessage: string): PaperlessError | null {
  if (status === 401 || status === 403) {
    return new PaperlessError(502, PAPERLESS_ERROR.TOKEN);
  }

  if (status === 404) {
    return new PaperlessError(404, notFoundMessage);
  }

  // 416 is a valid answer to a Range request and passes through.
  return status >= 400 && status !== 416 ? new PaperlessError(502, PAPERLESS_ERROR.UPSTREAM) : null;
}

/**
 * GET `path` (starting with "/api/") from paperless. `cache: 'no-store'` keeps Next's
 * fetch cache from writing the body to disk; `redirect: 'error'` keeps an upstream
 * redirect from steering the request. The timeout covers the wait for the response
 * headers only, so a long download is not cut off mid-stream.
 */
export async function paperlessGet(
  path: string,
  { search = {}, range, signal, timeoutMs = PAPERLESS_TIMEOUT_MS, notFoundMessage = PAPERLESS_ERROR.NOT_FOUND, fetchImpl = fetch }: GetOptions = {},
): Promise<Response> {
  const config = getPaperlessConfig();
  if (config === null) {
    throw new PaperlessError(503, PAPERLESS_ERROR.OFF);
  }

  const url = new URL(`${config.baseUrl}${path}`);
  for (const [key, value] of Object.entries(search)) {
    if (value !== undefined) {
      url.searchParams.set(key, value);
    }
  }

  // identity: fetch would transparently decode a gzip/br body, and the passed-through
  // Content-Length would then describe the compressed size — a truncated or hung download.
  const headers: Record<string, string> = { Authorization: `Token ${config.token}`, Accept: '*/*', 'Accept-Encoding': 'identity' };
  if (range !== undefined) {
    headers.Range = range;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => {
    controller.abort();
  }, timeoutMs);
  let res: Response;
  try {
    const abort = signal === undefined ? controller.signal : AbortSignal.any([signal, controller.signal]);
    res = await fetchImpl(url, { method: 'GET', headers, cache: 'no-store', redirect: 'error', signal: abort });
  } catch {
    throw new PaperlessError(502, PAPERLESS_ERROR.UNREACHABLE);
  } finally {
    clearTimeout(timer);
  }

  const error = upstreamError(res.status, notFoundMessage);
  if (error !== null) {
    await res.body?.cancel();
    throw error;
  }

  return res;
}

/**
 * GET + parse. A body that does not match the schema is an upstream error, not a 500.
 * Unlike a stream, a JSON body is small: the timeout covers reading it too, so a
 * paperless that stalls mid-body cannot hang the route.
 */
export async function paperlessJson<S extends z.ZodType>(path: string, schema: S, options: GetOptions = {}): Promise<z.output<S>> {
  const timeout = AbortSignal.timeout(options.timeoutMs ?? PAPERLESS_TIMEOUT_MS);
  const signal = options.signal === undefined ? timeout : AbortSignal.any([options.signal, timeout]);
  const res = await paperlessGet(path, { ...options, signal });
  let data: unknown;
  try {
    data = await res.json();
  } catch {
    throw new PaperlessError(502, PAPERLESS_ERROR.UPSTREAM);
  }

  const parsed = schema.safeParse(data);
  if (!parsed.success) {
    throw new PaperlessError(502, PAPERLESS_ERROR.UPSTREAM);
  }

  return parsed.data;
}

/** The file name in an upstream Content-Disposition (RFC 5987 `filename*` wins), or null. */
export function dispositionFileName(header: string | null): string | null {
  if (header === null) {
    return null;
  }

  const extended = /filename\*\s*=\s*[^']*'[^']*'([^;]+)/i.exec(header);
  if (extended !== null) {
    try {
      return decodeURIComponent(extended[1].trim());
    } catch {
      // Malformed percent-encoding: fall back to the plain parameter.
    }
  }

  // A quoted value may contain `;` — read it as a quoted-string first, a token second.
  const quoted = /filename\s*=\s*"((?:[^"\\]|\\.)*)"/i.exec(header);
  if (quoted !== null) {
    return quoted[1].replace(/\\(.)/g, '$1');
  }

  const token = /filename\s*=\s*([^;\s]+)/i.exec(header);
  return token === null ? null : token[1];
}

// Upstream headers that pass through; everything else (Set-Cookie, Server, Vary …) is dropped.
const PASS_HEADERS = ['Content-Type', 'Content-Length', 'Content-Range', 'Accept-Ranges'] as const;

/**
 * Streams the upstream body through unbuffered. Status (200/206/416) passes through;
 * Content-Disposition is always set and rebuilt (never copied), so a hostile file name
 * cannot break the header and an upstream HTML or SVG file can never render on the
 * notizen origin: `inline` is honoured only for PDF and raster images (isInlineSafeMime). Cache-Control:
 * no-store is set by proxy.ts for the whole prefix.
 */
export function streamUpstream(upstream: Response, { inline, fallbackName }: { inline: boolean; fallbackName: string }): NextResponse {
  const headers = new Headers({ 'X-Content-Type-Options': 'nosniff' });
  for (const name of PASS_HEADERS) {
    const value = upstream.headers.get(name);
    if (value !== null) {
      headers.set(name, value);
    }
  }

  try {
    const fileName = dispositionFileName(upstream.headers.get('Content-Disposition')) ?? fallbackName;
    const asInline = inline && isInlineSafeMime(upstream.headers.get('Content-Type'), { allowPdf: true });
    headers.set('Content-Disposition', contentDisposition(fileName, { inline: asInline }));
    return new NextResponse(upstream.body, { status: upstream.status, headers });
  } catch (err) {
    // Never leave the upstream connection open behind a failed reply.
    void upstream.body?.cancel();
    throw err;
  }
}
