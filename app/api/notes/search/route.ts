import { z } from 'zod';
import { route } from '@/lib/apiRoute';
import { NoteSearchQuerySchema } from '@/lib/apiSchemas';
import { filterNotesForCtx } from '@/lib/apiScope';
import { NoteSearchHitSchema } from '@/lib/entitySchemas';
import { listNotesWithContent } from '@/lib/fsNoteContent';
import { searchNotes } from '@/lib/noteSearch';
import { normalizeTagPath } from '@/lib/tagTree';

// Short hits instead of bodies, so an API client loads only the few notes it
// needs. The scope filter runs before the search.
export const GET = route({
  access: 'key',
  summary: 'Full-text search over title, tags and body; returns short hits, not bodies',
  description: 'Ranking: title match > tag match > body match, then match count, then newest.',
  query: NoteSearchQuerySchema,
  responses: { 200: z.array(NoteSearchHitSchema) },
}, async ({ session, query, reply }) => {
  const notes = filterNotesForCtx(session, await listNotesWithContent(session.root));
  return reply(200, searchNotes(notes, query.q, { tag: normalizeTagPath(query.tag ?? ''), limit: query.limit }));
});
