import { z } from 'zod';
import { ignoreNotFound } from '@/lib/apiHelpers';
import { route } from '@/lib/apiRoute';
import { SuccessSchema } from '@/lib/entitySchemas';
import { SYNC_ENTITY } from '@/lib/constants';
import { permanentlyDeleteNote } from '@/lib/fsTrash';
import { permanentlyDeleteTodo } from '@/lib/fsTodos';
import { revokeShare } from '@/lib/fsShares';
import { TrashTypeSchema } from '@/lib/apiSchemas';

// Cookie only: a permanent delete is irreversible. Idempotent — already gone is 200.
export const DELETE = route({
  access: 'cookie',
  summary: 'Permanently remove a single trashed item',
  params: z.object({ type: TrashTypeSchema, id: z.string() }),
  responses: { 200: SuccessSchema },
}, async ({ session, params, reply }) => {
  const { root, username } = session;
  if (params.type === SYNC_ENTITY.NOTE) {
    await ignoreNotFound(() => permanentlyDeleteNote(params.id, root));
    await revokeShare(username, params.id).catch((e: unknown) => {
      console.error('revokeShare failed', e);
    });
  } else {
    await ignoreNotFound(() => permanentlyDeleteTodo(params.id, root));
  }

  return reply(200, { success: true });
});
