import { z } from 'zod';
import { listAttachments, saveAttachment, getNote } from '@/lib/fsNotes';
import { route } from '@/lib/apiRoute';
import { IdParams, liveNoteScope } from '@/lib/apiSchemas';
import { ApiAttachmentSchema, ErrorSchema } from '@/lib/entitySchemas';


export const GET = route({
  access: 'key',
  scopedNote: liveNoteScope,
  summary: 'List attachments of a note',
  params: IdParams,
  responses: { 200: z.array(ApiAttachmentSchema), 404: ErrorSchema },
}, async ({ session, params, reply }) => {
  const note = session.note ?? (await getNote(params.id, session.root));
  return note ? reply(200, await listAttachments(params.id, session.root)) : reply(404, { error: 'Note not found' });
});

export const POST = route({
  access: 'key',
  scopedNote: liveNoteScope,
  summary: 'Upload an attachment (multipart/form-data, field "file")',
  params: IdParams,
  form: z.object({ file: z.file({ message: "No file provided. Send as multipart/form-data with key 'file'" }) }),
  responses: { 201: ApiAttachmentSchema },
}, async ({ session, params, form, reply }) => reply(201, await saveAttachment(params.id, form.file, session.root)));
