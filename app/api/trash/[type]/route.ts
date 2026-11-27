import { z } from 'zod';
import { route } from '@/lib/apiRoute';
import { SuccessSchema } from '@/lib/entitySchemas';
import { SYNC_ENTITY } from '@/lib/constants';
import { emptyNotesTrash } from '@/lib/fsTrash';
import { emptyTodosTrash } from '@/lib/fsTodos';
import { revokeShare } from '@/lib/fsShares';
import { TrashTypeSchema } from '@/lib/apiSchemas';

// Cookie only: emptying the trash is irreversible.
export const DELETE = route({
  access: 'cookie',
  summary: 'Empty the trash for one kind (notes or todos)',
  params: z.object({ type: TrashTypeSchema }),
  responses: { 200: SuccessSchema },
}, async ({ session, params, reply }) => {
  const { root, username } = session;
  if (params.type === SYNC_ENTITY.NOTE) {
    const removedNoteIds = await emptyNotesTrash(root);
    await Promise.all(
      removedNoteIds.map((id) =>
        revokeShare(username, id).catch((e: unknown) => {
          console.error('revokeShare failed', e);
        }),
      ),
    );
  } else {
    await emptyTodosTrash(root);
  }

  return reply(200, { success: true });
});
