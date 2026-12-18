'use client';

import { useCallback, useMemo, useState } from 'react';
import { usePathname } from 'next/navigation';
import { FileArchive, TriangleAlert, WifiOff } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Sidebar, SidebarGroup, SidebarGroupContent, SidebarMenu, useSidebar } from '@/components/ui/sidebar';
import { Skeleton } from '@/components/ui/skeleton';
import {
  DOCUMENTS_EMPTY_HINT,
  DOCUMENTS_ERROR_HINT,
  DOCUMENTS_LOAD_MORE,
  DOCUMENTS_OFFLINE_HINT,
  DOCUMENTS_SEARCH_PLACEHOLDER,
  DOCUMENTS_STATUS,
} from '@/lib/paperlessConstants';
import { DataContext, useData } from '../dataContext';
import { documentPath } from './documentPaths';
import { DocumentRow } from './DocumentRow';
import { DocumentsHint } from './DocumentsHint';
import { useDocumentSearch } from './useDocumentSearch';

/** The sidebar on /documents: live paperless search instead of the note list. Online only. */
export function DocumentsSidebar({ header }: { header: React.ReactNode }) {
  const pathname = usePathname();
  const { setOpenMobile } = useSidebar();
  const [query, setQuery] = useState('');
  const { docs, next, status, loadingMore, moreFailed, loadMore, refresh } = useDocumentSearch(query);
  const data = useData();
  // The cloud button in the header only knows `syncNow`: here it also reloads the paperless
  // list, so a freshly scanned document shows up without a page reload. allSettled keeps the
  // button busy until both are done; either failure reaches its error flash.
  const headerData = useMemo(() => ({
    ...data,
    syncNow: async () => {
      const results = await Promise.allSettled([data.syncNow(), refresh()]);
      const failed = results.find((r) => r.status === 'rejected');
      if (failed) {
        throw failed.reason;
      }
    },
  }), [data, refresh]);

  const onNavigate = useCallback(() => {
    setOpenMobile(false);
  }, [setOpenMobile]);

  return (
    <Sidebar variant="floating">
      <DataContext.Provider value={headerData}>{header}</DataContext.Provider>
      <div className="px-2">
        <Input
          type="search"
          aria-label={DOCUMENTS_SEARCH_PLACEHOLDER}
          placeholder={DOCUMENTS_SEARCH_PLACEHOLDER}
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
          }}
        />
      </div>
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
        {status === DOCUMENTS_STATUS.OFFLINE && <DocumentsHint icon={WifiOff} text={DOCUMENTS_OFFLINE_HINT} />}
        {status === DOCUMENTS_STATUS.ERROR && <DocumentsHint icon={TriangleAlert} text={DOCUMENTS_ERROR_HINT} />}
        {status === DOCUMENTS_STATUS.LOADING && (
          <div className="flex flex-col gap-2 p-2">
            {[0, 1, 2].map((i) => <Skeleton key={i} className="h-18 rounded-md" />)}
          </div>
        )}
        {status === DOCUMENTS_STATUS.READY && docs.length === 0 && <DocumentsHint icon={FileArchive} text={DOCUMENTS_EMPTY_HINT} />}
        {status === DOCUMENTS_STATUS.READY && docs.length > 0 && (
          <SidebarGroup>
            <SidebarGroupContent>
              <SidebarMenu>
                {docs.map((doc) => (
                  <DocumentRow
                    key={doc.id}
                    doc={doc}
                    isActive={pathname === documentPath(doc.id)}
                    onNavigate={onNavigate}
                  />
                ))}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        )}
        {status === DOCUMENTS_STATUS.READY && next !== null && (
          <div className="mb-2 flex flex-col items-center gap-1">
            {moreFailed && <p role="status" className="text-xs text-destructive">{DOCUMENTS_ERROR_HINT}</p>}
            <Button type="button" variant="outline" size="sm" disabled={loadingMore} onClick={loadMore}>
              {DOCUMENTS_LOAD_MORE}
            </Button>
          </div>
        )}
      </div>
    </Sidebar>
  );
}
