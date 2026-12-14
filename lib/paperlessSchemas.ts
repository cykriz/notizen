import { z } from 'zod';
import { ErrorSchema } from './entitySchemas';
import { PAPERLESS_PAGE_SIZE_DEFAULT, PAPERLESS_PAGE_SIZE_MAX, PAPERLESS_VARIANTS } from './paperlessConstants';

// Upstream shapes (only the fields read) and the slim replies of the paperless
// routes. Replies are always built from the parsed upstream data, never the raw
// body: route() sends what it is given, so owner/permissions/notes would leak.

export const UpstreamDocumentSchema = z.object({
  id: z.number(),
  title: z.string(),
  original_file_name: z.string().nullish(),
  created: z.string(),
  tags: z.array(z.number()).default([]),
  correspondent: z.number().nullish(),
  document_type: z.number().nullish(),
  page_count: z.number().nullish(),
  content: z.string().nullish(),
});
export type UpstreamDocument = z.infer<typeof UpstreamDocumentSchema>;

export const UpstreamPageSchema = z.object({
  count: z.number(),
  next: z.string().nullish(),
  results: z.array(UpstreamDocumentSchema),
});

export const UpstreamNamesSchema = z.object({
  results: z.array(z.object({ id: z.number(), name: z.string() })),
});

export const PaperlessDocumentSchema = z.object({
  id: z.number().int(),
  title: z.string(),
  originalFileName: z.string().nullable(),
  created: z.string().describe('ISO date the document was created'),
  pageCount: z.number().nullable(),
  correspondent: z.string().nullable().describe('Resolved correspondent name'),
  documentType: z.string().nullable().describe('Resolved document type name'),
  tags: z.array(z.object({ id: z.number().int(), name: z.string() })),
});
export type PaperlessDocument = z.infer<typeof PaperlessDocumentSchema>;

export const PaperlessDocumentPageSchema = z.object({
  count: z.number().int().describe('Total number of matching documents'),
  next: z.number().int().nullable().describe('Page number to request next, null on the last page'),
  results: z.array(PaperlessDocumentSchema),
});
export type PaperlessDocumentPage = z.infer<typeof PaperlessDocumentPageSchema>;

export const PaperlessDocumentDetailSchema = PaperlessDocumentSchema.extend({
  content: z.string().describe('OCR text of the document'),
});

const positiveInt = z.coerce.number().int().positive();

// The upstream path is built from this number only, so no request can steer it elsewhere.
export const DocumentIdParams = z.object({ id: positiveInt.describe('paperless document id') });

export const DocumentVariantParams = DocumentIdParams.extend({
  variant: z.enum(PAPERLESS_VARIANTS).describe('"thumb" (image), "preview" (inline PDF), "download" (attachment)'),
});

export const DocumentListQuery = z.object({
  query: z.string().optional().describe('Full-text search: whole words, wildcards like `condir*`, relevance-ranked'),
  text: z.string().optional().describe(
    'Substring search on title and OCR text, case- and accent-insensitive, relevance-ranked '
    + '(paperless\'s own "Title & content" search). Not combinable with `query`',
  ),
  page: positiveInt.optional(),
  page_size: positiveInt.max(PAPERLESS_PAGE_SIZE_MAX).optional().describe(`Default ${String(PAPERLESS_PAGE_SIZE_DEFAULT)}`),
  tag: positiveInt.optional().describe('Only documents carrying this paperless tag id'),
}).refine((q) => searchTerm(q.query) === undefined || searchTerm(q.text) === undefined, {
  // paperless answers both with a 400, which would surface here as a misleading 502.
  message: 'Query parameters query and text are mutually exclusive',
});

// Blank counts as absent: `?query=` lists like no query at all.
function searchTerm(value: string | undefined): string | undefined {
  const trimmed = value?.trim();
  return trimmed === '' ? undefined : trimmed;
}

/** The upstream search params of a document list request. Without a search, most recently added (scanned) first;
 *  both searches carry paperless's relevance score, so they keep its ranking. */
export function documentListSearch(q: { query?: string; text?: string }) {
  const query = searchTerm(q.query);
  const text = searchTerm(q.text);
  return { query, text, ordering: query === undefined && text === undefined ? '-added' : undefined };
}

export const DocumentFileQuery = z.object({
  original: z.enum(['true', 'false']).optional().describe('"true" = the original upload instead of the archived PDF (download only)'),
});

/** The page number in a paperless `next` URL, or null. The URL itself never leaves the server. */
export function nextPageNumber(next: string | null | undefined): number | null {
  if (next === null || next === undefined) {
    return null;
  }

  // Relative or absolute: the base only completes a relative one, it never leaves the server.
  const page = Number(new URL(next, 'http://paperless.invalid').searchParams.get('page'));
  return Number.isInteger(page) && page > 0 ? page : null;
}

// Errors a paperless route never replies with itself: PaperlessError is thrown and
// mapped by route()'s catch (errorResponse). Declared so the spec documents them.
export const PAPERLESS_JSON_ERRORS = { 502: ErrorSchema, 503: ErrorSchema } as const;
export const PAPERLESS_RAW_ERRORS = {
  404: { contentType: 'application/json', description: 'Document not found (or not visible to the paperless token)' },
  502: { contentType: 'application/json', description: 'paperless unreachable, or its token is misconfigured' },
  503: { contentType: 'application/json', description: 'paperless integration not configured' },
} as const;

// Reply of the upload: paperless queued the file; the document exists only once its task finishes.
export const PaperlessUploadSchema = z.object({
  task: z.string().describe('paperless consumption task UUID'),
});
