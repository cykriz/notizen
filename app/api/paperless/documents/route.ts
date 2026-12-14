import { route } from '@/lib/apiRoute';
import { FileUploadForm } from '@/lib/apiSchemas';
import { paperlessJson, paperlessUpload } from '@/lib/paperlessClient';
import { PAPERLESS_ERROR, PAPERLESS_LIST_FIELDS, PAPERLESS_PAGE_SIZE_DEFAULT } from '@/lib/paperlessConstants';
import { ErrorSchema } from '@/lib/entitySchemas';
import { loadPaperlessNames, toPaperlessDocument } from '@/lib/paperlessNames';
import {
  DocumentListQuery,
  documentListSearch,
  nextPageNumber,
  PAPERLESS_JSON_ERRORS,
  PaperlessDocumentPageSchema,
  PaperlessUploadSchema,
  UpstreamPageSchema,
} from '@/lib/paperlessSchemas';

// Live passthrough of the paperless document list: nothing is stored, the reply is
// rebuilt field by field from the parsed upstream page.
export const GET = route({
  access: 'key',
  summary: 'Search or list scanned paperless documents (live passthrough)',
  description:
    'Visibility is governed by paperless (the configured token), not by the notes tag scope. '
    + '`query` is the full-text search (whole words, wildcards), `text` the substring search on title and OCR text; '
    + 'without either the most recently added documents come first. Page with `page` until `next` is null.',
  query: DocumentListQuery,
  // 404: `page` past the last page (paperless pages like DRF).
  responses: { 200: PaperlessDocumentPageSchema, 404: ErrorSchema.describe('Page out of range'), ...PAPERLESS_JSON_ERRORS },
}, async ({ query, reply }) => {
  const [page, names] = await Promise.all([
    paperlessJson('/api/documents/', UpstreamPageSchema, {
      search: {
        ...documentListSearch(query),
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

// Upload into paperless's normal consumption, as a scan would arrive. Only the file is
// forwarded; extra form fields are dropped by the schema, so the key cannot set tags,
// owner or other metadata. Nothing is kept in notizen.
export const POST = route({
  access: 'key',
  summary: 'Upload a document into paperless (multipart/form-data, field "file")',
  description:
    'Queues the file for paperless consumption (OCR, matching, workflows); paperless adds its configured inbox tag(s). '
    + 'The reply carries the consumption task ID — the document is searchable once paperless has finished.',
  form: FileUploadForm,
  responses: { 202: PaperlessUploadSchema, 400: ErrorSchema.describe('Missing or unsupported file'), ...PAPERLESS_JSON_ERRORS },
}, async ({ form, reply }) => reply(202, { task: await paperlessUpload(form.file) }));
