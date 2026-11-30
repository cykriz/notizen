import type { z } from 'zod';
import { DOCUMENTS_STATUS } from '@/lib/paperlessConstants';
import { tryFetch } from '@/lib/tryFetch';

export type FetchFailure = typeof DOCUMENTS_STATUS.OFFLINE | typeof DOCUMENTS_STATUS.ERROR | typeof DOCUMENTS_STATUS.NOT_FOUND;

/**
 * One GET against the paperless passthrough from the browser, parsed with the route's
 * own reply schema — the one place that maps a response to a documents UI state.
 * tryFetch: null on a network failure (offline), and a 401 already redirects to /login.
 * An AbortError on `signal` is rethrown, so a superseded request never sets state.
 */
export async function fetchPaperless<S extends z.ZodType>(url: string, schema: S, signal?: AbortSignal): Promise<z.output<S> | FetchFailure> {
  const res = await tryFetch(url, { signal, cache: 'no-store' });
  signal?.throwIfAborted();
  if (res === null) {
    return DOCUMENTS_STATUS.OFFLINE;
  }

  if (res.status === 404) {
    return DOCUMENTS_STATUS.NOT_FOUND;
  }

  if (!res.ok) {
    return DOCUMENTS_STATUS.ERROR;
  }

  try {
    const parsed = schema.safeParse(await res.json());
    return parsed.success ? parsed.data : DOCUMENTS_STATUS.ERROR;
  } catch {
    return DOCUMENTS_STATUS.ERROR;
  }
}
