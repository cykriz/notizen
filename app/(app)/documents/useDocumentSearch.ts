'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useOnlineStatus } from '@/hooks/useOnlineStatus';
import { DOCUMENTS_SEARCH_DEBOUNCE_MS, DOCUMENTS_STATUS, PAPERLESS_DOCUMENTS_API } from '@/lib/paperlessConstants';
import { PaperlessDocumentPageSchema, type PaperlessDocument, type PaperlessDocumentPage } from '@/lib/paperlessSchemas';
import type { DocumentsStatus } from '@/lib/types';
import { fetchPaperless, type FetchFailure } from './fetchPaperless';

// Live search against the paperless passthrough. Online-only by design: nothing is
// cached (the SW bypasses /api/paperless/, proxy.ts marks it no-store), so offline
// the hook reports 'offline' and the view shows its hint instead of a list.


interface SearchState {
  // The query `docs` and `next` belong to: "Mehr laden" pages with it, not with the
  // one still being typed (debounce window).
  query: string;
  docs: PaperlessDocument[];
  next: number | null;
  status: DocumentsStatus;
  loadingMore: boolean;
  // A later page failed: the list stays, the failure shows next to "Mehr laden".
  moreFailed: boolean;
}

const INITIAL: SearchState = { query: '', docs: [], next: null, status: DOCUMENTS_STATUS.LOADING, loadingMore: false, moreFailed: false };

function fetchPage(query: string, page: number, signal: AbortSignal): Promise<PaperlessDocumentPage | FetchFailure> {
  const params = new URLSearchParams({ page: String(page) });
  if (query.trim() !== '') {
    // Substring, like paperless's own "Title & content" search; `query` would match whole words only.
    params.set('text', query.trim());
  }

  return fetchPaperless(`${PAPERLESS_DOCUMENTS_API}?${params.toString()}`, PaperlessDocumentPageSchema, signal);
}

export function useDocumentSearch(query: string) {
  const { isOnline } = useOnlineStatus();
  const [state, setState] = useState<SearchState>(INITIAL);
  const abortRef = useRef<AbortController | null>(null);

  // Page 1 replaces the list, later pages append. A newer request aborts the older one.
  // Resolves false only when this request failed; aborted counts as ok (the newer one owns the state).
  const load = useCallback(async (q: string, page: number): Promise<boolean> => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setState((s) => (page === 1 ? { ...s, status: DOCUMENTS_STATUS.LOADING } : { ...s, loadingMore: true, moreFailed: false }));
    let result: PaperlessDocumentPage | FetchFailure;
    try {
      result = await fetchPage(q, page, controller.signal);
    } catch {
      // Aborted by a newer request: that one owns the state.
      return true;
    }

    setState((s) => {
      if (typeof result === 'string') {
        // A list has no "not found": a page past the end is an error like any other.
        const status = result === DOCUMENTS_STATUS.OFFLINE ? result : DOCUMENTS_STATUS.ERROR;
        return page === 1 ? { ...s, status, loadingMore: false } : { ...s, loadingMore: false, moreFailed: true };
      }

      const docs = page === 1 ? result.results : [...s.docs, ...result.results];
      return { query: q, docs, next: result.next, status: DOCUMENTS_STATUS.READY, loadingMore: false, moreFailed: false };
    });
    return typeof result !== 'string';
  }, []);

  useEffect(() => {
    if (!isOnline) {
      return;
    }

    const timer = setTimeout(() => {
      void load(query, 1);
    }, DOCUMENTS_SEARCH_DEBOUNCE_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [query, isOnline, load]);

  useEffect(() => () => {
    abortRef.current?.abort();
  }, []);

  const { next, query: listQuery } = state;
  const loadMore = useCallback(() => {
    if (next !== null) {
      void load(listQuery, next);
    }
  }, [load, listQuery, next]);

  // On-demand reload of page 1 for what the search box shows now (the cloud button), not the
  // debounced list query. Rejects on failure so the button can flash its error state.
  const refresh = useCallback(async () => {
    if (!(await load(query, 1))) {
      throw new Error('paperless document list could not be reloaded');
    }
  }, [load, query]);

  return { ...state, status: isOnline ? state.status : DOCUMENTS_STATUS.OFFLINE, loadMore, refresh };
}
