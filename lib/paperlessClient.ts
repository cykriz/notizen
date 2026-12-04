import { z } from 'zod';
import { PAPERLESS_ERROR, PAPERLESS_TIMEOUT_MS, PAPERLESS_UPLOAD_TIMEOUT_MS, PAPERLESS_TOKEN_ENV, PAPERLESS_URL_ENV } from './paperlessConstants';

// The only module that knows the paperless URL and token. Reads go through paperlessGet,
// which has no method or body parameter; the single write is paperlessUpload, fixed to
// post_document/ with one `document` field. Every failure becomes a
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

function requireConfig(): PaperlessConfig {
  const config = getPaperlessConfig();
  if (config === null) {
    throw new PaperlessError(503, PAPERLESS_ERROR.OFF);
  }

  return config;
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

/** fetch with a header timeout; `cache`/`redirect` are fixed for every call. */
async function timedFetch(fetchImpl: typeof fetch, url: URL, init: RequestInit, timeoutMs: number, signal?: AbortSignal): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => {
    controller.abort();
  }, timeoutMs);
  try {
    const abort = signal === undefined ? controller.signal : AbortSignal.any([signal, controller.signal]);
    return await fetchImpl(url, { ...init, cache: 'no-store', redirect: 'error', signal: abort });
  } catch {
    throw new PaperlessError(502, PAPERLESS_ERROR.UNREACHABLE);
  } finally {
    clearTimeout(timer);
  }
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
  const config = requireConfig();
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

  const res = await timedFetch(fetchImpl, url, { method: 'GET', headers }, timeoutMs, signal);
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
  return await parseBody(await paperlessGet(path, { ...options, signal }), schema);
}

/** The JSON body parsed by `schema`; unreadable or mismatching is an upstream error, not a 500. */
async function parseBody<S extends z.ZodType>(res: Response, schema: S): Promise<z.output<S>> {
  const data: unknown = await res.json().catch(() => undefined);
  const parsed = schema.safeParse(data);
  if (!parsed.success) {
    throw new PaperlessError(502, PAPERLESS_ERROR.UPSTREAM);
  }

  return parsed.data;
}

/** A rejected file is the caller's 400; otherwise the GET rule, except a 404 has no document to name here. */
function uploadError(status: number): PaperlessError {
  if (status === 400) {
    return new PaperlessError(400, PAPERLESS_ERROR.UNSUPPORTED_FILE);
  }

  const error = upstreamError(status, PAPERLESS_ERROR.UPSTREAM);
  return error === null || error.status === 404 ? new PaperlessError(502, PAPERLESS_ERROR.UPSTREAM) : error;
}

/**
 * Hands `file` to paperless's normal consumption (post_document/) and returns the task
 * UUID. Only `document` is sent: paperless applies its own inbox tags and matching, as
 * for a scan. The timeout spans the whole exchange — sending the file and reading the reply.
 */
export async function paperlessUpload(file: File, { fetchImpl = fetch }: Pick<GetOptions, 'fetchImpl'> = {}): Promise<string> {
  const config = requireConfig();
  const body = new FormData();
  body.append('document', file, file.name);
  const url = new URL(`${config.baseUrl}/api/documents/post_document/`);
  // The outer signal also bounds parseBody; timedFetch's own timer is the same length and never fires first.
  const signal = AbortSignal.timeout(PAPERLESS_UPLOAD_TIMEOUT_MS);
  const res = await timedFetch(fetchImpl, url, { method: 'POST', headers: { Authorization: `Token ${config.token}` }, body }, PAPERLESS_UPLOAD_TIMEOUT_MS, signal);
  if (!res.ok) {
    await res.body?.cancel();
    throw uploadError(res.status);
  }

  return await parseBody(res, z.string().min(1));
}
