'use client';

import { useEffect, useState } from 'react';
import { FileQuestion, TriangleAlert, WifiOff } from 'lucide-react';
import { Skeleton } from '@/components/ui/skeleton';
import { useOnlineStatus } from '@/hooks/useOnlineStatus';
import {
  DOCUMENTS_STATUS,
  PAPERLESS_VARIANT,
  DOCUMENTS_ERROR_HINT,
  DOCUMENTS_NOT_FOUND_HINT,
  DOCUMENTS_OFFLINE_HINT,
} from '@/lib/paperlessConstants';
import { PaperlessDocumentSchema, type PaperlessDocument } from '@/lib/paperlessSchemas';
import { DocumentActions } from './DocumentActions';
import { documentApiPath } from './documentPaths';
import { fetchPaperless, type FetchFailure } from './fetchPaperless';
import { documentMeta } from './DocumentRow';
import { DocumentsHint } from './DocumentsHint';
import { OpenListButton } from './OpenListButton';

type Loaded = PaperlessDocument | typeof DOCUMENTS_STATUS.LOADING | FetchFailure;

// Fetched in the browser on purpose: a server render would put the metadata into the
// page HTML, which the service worker caches for navigations — a copy of the document.
// The detail reply carries the OCR text the pane does not show; that transfer is an
// accepted cost — the alternative is a second variant of the detail route.
const fetchDocument = (id: string) => fetchPaperless(documentApiPath(id), PaperlessDocumentSchema);

/** The main view of one document: title, date · correspondent, inline PDF, download. */
export function DocumentPane({ id }: { id: string }) {
  const { isOnline } = useOnlineStatus();
  const [doc, setDoc] = useState<Loaded>(DOCUMENTS_STATUS.LOADING);

  useEffect(() => {
    if (!isOnline) {
      return;
    }

    let current = true;
    void fetchDocument(id).then((result) => {
      if (current) {
        setDoc(result);
      }
    });
    return () => {
      current = false;
    };
  }, [id, isOnline]);

  const shown: Loaded = isOnline ? doc : DOCUMENTS_STATUS.OFFLINE;
  if (shown === DOCUMENTS_STATUS.OFFLINE) {
    return <DocumentsHint icon={WifiOff} text={DOCUMENTS_OFFLINE_HINT}><OpenListButton /></DocumentsHint>;
  }

  if (shown === DOCUMENTS_STATUS.NOT_FOUND || shown === DOCUMENTS_STATUS.ERROR) {
    const notFound = shown === DOCUMENTS_STATUS.NOT_FOUND;
    const text = notFound ? DOCUMENTS_NOT_FOUND_HINT : DOCUMENTS_ERROR_HINT;
    return <DocumentsHint icon={notFound ? FileQuestion : TriangleAlert} text={text}><OpenListButton /></DocumentsHint>;
  }

  return (
    // Below lg the PDF runs edge to edge: only the info row keeps a gutter, the frame has
    // no padding, border or radius around it. From lg it sits in the padded, framed pane.
    <div className="flex min-h-0 flex-1 flex-col gap-3 lg:p-6">
      <div className="flex flex-wrap items-center gap-3 px-4 pt-4 lg:p-0">
        {/* Own row below lg, so the buttons wrap underneath instead of squeezing the title. */}
        <div className="min-w-0 basis-full lg:basis-0 lg:flex-1">
          {shown === DOCUMENTS_STATUS.LOADING ? (
            <Skeleton className="h-6 w-2/3" />
          ) : (
            <>
              <h1 className="truncate text-lg font-medium">{shown.title}</h1>
              <p className="text-sm text-muted-foreground">{documentMeta(shown)}</p>
            </>
          )}
        </div>
        <OpenListButton />
        <DocumentActions id={id} />
      </div>
      <iframe
        src={documentApiPath(id, PAPERLESS_VARIANT.PREVIEW)}
        title={shown === DOCUMENTS_STATUS.LOADING ? id : shown.title}
        data-testid="document-preview"
        className="min-h-0 w-full flex-1 bg-muted lg:rounded-md lg:border"
      />
    </div>
  );
}
