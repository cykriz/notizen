import { route } from '@/lib/apiRoute';
import { filterNotesForCtx } from '@/lib/apiScope';
import { ApiTrashResponseSchema } from '@/lib/entitySchemas';
import { getUserSettings } from '@/lib/fsUserSettings';
import { listTrashedNotes } from '@/lib/fsTrash';
import { purgeExpiredTrash } from '@/lib/fsTrashPurge';
import { listTrashedTodos } from '@/lib/fsTodos';
import { revokeShare } from '@/lib/fsShares';

// Returns both kinds; each sidebar renders only its own (notes vs todos).
export const GET = route({
  access: 'key',
  summary: 'List trashed notes (in scope) and todos; expired entries are purged first',
  responses: { 200: ApiTrashResponseSchema },
}, async ({ session, reply }) => {
  const { root, username } = session;
  const { retentionDays } = await getUserSettings(root);
  // Auto-purge permanently deletes note dirs → revoke their shares too (matches
  // the manual empty/permanent-delete paths). revokeShare is a no-op for unshared
  // notes, and noteIds is empty on a purge that removed nothing.
  const { noteIds } = await purgeExpiredTrash(root, retentionDays);
  await Promise.all(
    noteIds.map((id) =>
      revokeShare(username, id).catch((e: unknown) => {
        console.error('revokeShare failed', e);
      }),
    ),
  );
  const [notes, todos] = await Promise.all([listTrashedNotes(root), listTrashedTodos(root)]);
  // A key session sees only trashed notes in its tag scope; todos are never scoped.
  return reply(200, { retentionDays, notes: filterNotesForCtx(session, notes), todos });
});
