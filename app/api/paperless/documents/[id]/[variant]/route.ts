import { rawRoute } from '@/lib/apiRoute';
import { RangeHeaders } from '@/lib/apiSchemas';
import { paperlessGet } from '@/lib/paperlessClient';
import { streamUpstream } from '@/lib/paperlessStream';
import { DocumentFileQuery, DocumentVariantParams, PAPERLESS_RAW_ERRORS } from '@/lib/paperlessSchemas';
import type { DocumentVariant } from '@/lib/types';
import { PAPERLESS_VARIANT } from '@/lib/paperlessConstants';

// Whether each binary view of a document is shown inline (paperless's own path
// segment is the variant name). Exhaustive on purpose: a new variant without an
// entry here does not compile.
const INLINE: Record<DocumentVariant, boolean> = {
  [PAPERLESS_VARIANT.THUMB]: true,
  [PAPERLESS_VARIANT.PREVIEW]: true,
  [PAPERLESS_VARIANT.DOWNLOAD]: false,
};

// Content-Type is whatever paperless serves (image, PDF, original upload).
const FILE = '*/*';

export const GET = rawRoute({
  access: 'key',
  summary: 'Stream a paperless document: thumbnail, inline PDF preview, or download (supports Range)',
  description:
    '"thumb" = image, "preview" = archived PDF inline, "download" = attachment (`original=true` for the '
    + 'original upload). Read-only passthrough; nothing is stored.',
  params: DocumentVariantParams,
  query: DocumentFileQuery,
  headers: RangeHeaders,
  responses: {
    200: { contentType: FILE, description: 'File bytes; Content-Type as served by paperless' },
    206: { contentType: FILE, description: 'Partial content (Range request)' },
    416: { description: 'Range not satisfiable' },
    ...PAPERLESS_RAW_ERRORS,
  },
}, async ({ params, query, headers }) => {
  const original = params.variant === PAPERLESS_VARIANT.DOWNLOAD && query.original === 'true';
  const upstream = await paperlessGet(`/api/documents/${String(params.id)}/${params.variant}/`, {
    search: { original: original ? 'true' : undefined },
    range: headers.Range,
  });
  return streamUpstream(upstream, { inline: INLINE[params.variant], fallbackName: `document-${String(params.id)}` });
});
