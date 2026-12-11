import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { listNotes, createNote } from '@/lib/fsNotes';
import { route } from '@/lib/apiRoute';
import { CreateNoteSchema } from '@/lib/apiSchemas';
import { filterNotesForCtx, scopeNoteInput } from '@/lib/apiScope';
import { ApiNoteSchema, ApiNoteSummarySchema } from '@/lib/entitySchemas';
import { resolveWikiLinksForSession } from '@/lib/noteWikiLinksApi';

export const GET = route({
  access: 'key',
  summary: 'List notes in scope (no bodies) — prefer /api/notes/search',
  responses: { 200: z.array(ApiNoteSummarySchema) },
}, async ({ session, reply }) => reply(200, filterNotesForCtx(session, await listNotes(session.root))));

export const POST = route({
  access: 'key',
  summary: 'Create a note; with a key every tag is placed under the scope (no tags → the scope tag)',
  body: CreateNoteSchema,
  responses: { 201: ApiNoteSchema },
}, async ({ session, body, reply }) => {
  const note = await createNote(scopeNoteInput(session, await resolveWikiLinksForSession(session, body), { isCreate: true }), session.root);
  revalidatePath('/notes');
  return reply(201, note);
});
