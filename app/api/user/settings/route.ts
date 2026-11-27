import { z } from 'zod';
import { route } from '@/lib/apiRoute';
import { ApiUserSettingsSchema } from '@/lib/entitySchemas';
import { getUserSettings, updateUserSettings } from '@/lib/fsUserSettings';
import { purgeExpiredTrash } from '@/lib/fsTrashPurge';
import { revokeShare } from '@/lib/fsShares';
import { MIN_TRASH_RETENTION_DAYS, MAX_TRASH_RETENTION_DAYS } from '@/lib/constants';

// Cookie only: user settings stay with the app.
export const GET = route({
  access: 'cookie',
  summary: 'Get the user settings',
  responses: { 200: ApiUserSettingsSchema },
}, async ({ session, reply }) => reply(200, await getUserSettings(session.root)));

// Save the retention window, then apply it immediately (purge now-expired items).
export const PUT = route({
  access: 'cookie',
  summary: 'Update the user settings',
  body: z.object({
    retentionDays: z.number().int().min(MIN_TRASH_RETENTION_DAYS).max(MAX_TRASH_RETENTION_DAYS),
  }),
  responses: {
    200: ApiUserSettingsSchema.extend({ purged: z.strictObject({ notes: z.number(), todos: z.number() }) }),
  },
}, async ({ session, body, reply }) => {
  const { root, username } = session;
  const settings = await updateUserSettings(root, body);
  const { noteIds, todos } = await purgeExpiredTrash(root, settings.retentionDays);
  // Revoke shares of the notes the shortened window just permanently deleted.
  await Promise.all(
    noteIds.map((id) =>
      revokeShare(username, id).catch((e: unknown) => {
        console.error('revokeShare failed', e);
      }),
    ),
  );
  return reply(200, { ...settings, purged: { notes: noteIds.length, todos } });
});
