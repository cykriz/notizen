import { route } from '@/lib/apiRoute';
import { ErrorSchema } from '@/lib/entitySchemas';
import { paperlessJson } from '@/lib/paperlessClient';
import { loadPaperlessNames, toPaperlessDocument } from '@/lib/paperlessNames';
import { DocumentIdParams, PAPERLESS_JSON_ERRORS, PaperlessDocumentDetailSchema, UpstreamDocumentSchema } from '@/lib/paperlessSchemas';

// One document's metadata plus its OCR text — what an AI client reads instead of the PDF.
export const GET = route({
  access: 'key',
  summary: 'Get one paperless document: metadata with resolved names and its OCR text',
  description: 'Read-only passthrough; nothing is stored. The file itself: GET …/{id}/preview or …/{id}/download.',
  params: DocumentIdParams,
  responses: { 200: PaperlessDocumentDetailSchema, 404: ErrorSchema, ...PAPERLESS_JSON_ERRORS },
}, async ({ params, reply }) => {
  const [doc, names] = await Promise.all([
    paperlessJson(`/api/documents/${String(params.id)}/`, UpstreamDocumentSchema),
    loadPaperlessNames(),
  ]);
  return reply(200, { ...toPaperlessDocument(doc, names), content: doc.content ?? '' });
});
