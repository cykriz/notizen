import { route } from '@/lib/apiRoute';
import { paperlessJson } from '@/lib/paperlessClient';
import { PAPERLESS_ERROR, PAPERLESS_LIST_FIELDS, PAPERLESS_PAGE_SIZE_DEFAULT } from '@/lib/paperlessConstants';
import { ErrorSchema } from '@/lib/entitySchemas';
import { loadPaperlessNames, toPaperlessDocument } from '@/lib/paperlessNames';
import {
  DocumentListQuery,
  nextPageNumber,
  PAPERLESS_JSON_ERRORS,
  PaperlessDocumentPageSchema,
  UpstreamPageSchema,
} from '@/lib/paperlessSchemas';

// Live passthrough of the paperless document list: nothing is stored, the reply is
// rebuilt field by field from the parsed upstream page.
export const GET = route({
  access: 'key',
  summary: 'Search or list scanned paperless documents (read-only passthrough)',
  description:
    'Visibility is governed by paperless (the configured token), not by the notes tag scope. '
    + 'Without `query` the newest documents come first. Page with `page` until `next` is null.',
  query: DocumentListQuery,
  // 404: `page` past the last page (paperless pages like DRF).
  responses: { 200: PaperlessDocumentPageSchema, 404: ErrorSchema.describe('Page out of range'), ...PAPERLESS_JSON_ERRORS },
}, async ({ query, reply }) => {
  const text = query.query?.trim() ?? '';
  const [page, names] = await Promise.all([
    paperlessJson('/api/documents/', UpstreamPageSchema, {
      search: {
        query: text === '' ? undefined : text,
        ordering: text === '' ? '-created' : undefined,
        tags__id__all: query.tag?.toString(),
        page: query.page?.toString(),
        page_size: String(query.page_size ?? PAPERLESS_PAGE_SIZE_DEFAULT),
        fields: PAPERLESS_LIST_FIELDS.join(','),
      },
      notFoundMessage: PAPERLESS_ERROR.PAGE_NOT_FOUND,
    }),
    loadPaperlessNames(),
  ]);
  return reply(200, {
    count: page.count,
    next: nextPageNumber(page.next),
    results: page.results.map((doc) => toPaperlessDocument(doc, names)),
  });
});
