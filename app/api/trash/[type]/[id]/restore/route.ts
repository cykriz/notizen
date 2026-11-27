import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { route } from '@/lib/apiRoute';
import { SuccessSchema } from '@/lib/entitySchemas';
import { SYNC_ENTITY } from '@/lib/constants';
import { restoreNoteFromTrash } from '@/lib/fsTrash';
import { restoreTodo } from '@/lib/fsTodos';
import { TrashTypeSchema } from '@/lib/apiSchemas';

// A trashed note is scope-checked (key requests) before the restore runs; a todo is not scoped.
export const POST = route({
  access: 'key',
  scopedNote: { trashed: true, id: (p) => (p.type === SYNC_ENTITY.NOTE ? p.id : null) },
  summary: 'Restore a trashed note or todo; type is "note" or "todo"',
  description: 'For type=todo a 404 only means the todo is not in the trash; todos are not tag-scoped.',
  params: z.object({ type: TrashTypeSchema, id: z.string() }),
  responses: { 200: SuccessSchema },
}, async ({ session, params, reply }) => {
  if (params.type === SYNC_ENTITY.NOTE) {
    await restoreNoteFromTrash(params.id, session.root);
    revalidatePath('/notes');
  } else {
    await restoreTodo(params.id, session.root);
    revalidatePath('/todos');
  }

  return reply(200, { success: true });
});
