import { revalidatePath } from 'next/cache';
import { getNote, updateNote } from '@/lib/fsNotes';
import { moveNoteToTrash } from '@/lib/fsTrash';
import { findConflict, ignoreNotFound } from '@/lib/apiHelpers';
import { AUTH_VIA } from '@/lib/apiKeyConstants';
import { route } from '@/lib/apiRoute';
import { ExpectedVersionHeaders, IdParams, liveNoteScope, UpdateNoteSchema } from '@/lib/apiSchemas';
import { scopeNoteInput } from '@/lib/apiScope';
import { ApiNoteSchema, ErrorSchema, NoteConflictSchema, SuccessSchema } from '@/lib/entitySchemas';

// liveNoteScope: for an API-key request route() checks the tag scope before the body
// is read or the handler runs (lib/apiSession.ts) — before findConflict, too.

export const GET = route({
  access: 'key',
  scopedNote: liveNoteScope,
  summary: 'Get a note with body and attachments',
  params: IdParams,
  responses: { 200: ApiNoteSchema, 404: ErrorSchema },
}, async ({ session, params, reply }) => {
  const note = session.note ?? (await getNote(params.id, session.root));
  return note ? reply(200, note) : reply(404, { error: 'Note not found' });
});

export const PUT = route({
  access: 'key',
  scopedNote: liveNoteScope,
  summary: 'Update a note; send X-Expected-UpdatedAt to detect concurrent edits',
  description:
    'On 409 the body carries the current note in serverVersion: re-apply the change to it and retry once. '
    + 'Attachments are never deleted by a content change; removing a link only unlinks the file. '
    + 'Deleting an attachment is only possible in the app, not with an API key.',
  params: IdParams,
  headers: ExpectedVersionHeaders,
  body: UpdateNoteSchema,
  responses: { 200: ApiNoteSchema, 409: NoteConflictSchema },
}, async ({ session, params, headers, body, reply }) => {
  const { note: loaded, root } = session;
  const conflict = await findConflict(headers['X-Expected-UpdatedAt'], async () => await (loaded ?? getNote(params.id, root)));
  if (conflict) {
    return reply(409, { error: 'conflict', serverVersion: conflict });
  }

  const note = await updateNote(params.id, scopeNoteInput(session, body, { isCreate: false }), root);
  revalidatePath('/notes');
  revalidatePath(`/notes/${params.id}`);
  return reply(200, note);
});

export const DELETE = route({
  access: 'key',
  scopedNote: liveNoteScope,
  summary: 'Move a note to the trash (restorable)',
  params: IdParams,
  responses: { 200: SuccessSchema },
}, async ({ session, params, reply }) => {
  // Move to trash instead of hard-deleting. The share stays intact (a trashed note
  // resolves to null, so its share page shows a fallback); it is only revoked on
  // permanent delete / empty trash. With the API key an unknown or already trashed
  // id has already answered 404 (scopedNote); the app's cookie keeps the idempotent 200.
  const trash = () => moveNoteToTrash(params.id, session.root);
  await (session.via === AUTH_VIA.API_KEY ? trash() : ignoreNotFound(trash));
  revalidatePath('/notes');
  return reply(200, { success: true });
});
