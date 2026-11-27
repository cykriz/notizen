import { z } from 'zod';
import { deleteAttachment } from '@/lib/fsNotes';
import { route } from '@/lib/apiRoute';
import { SuccessSchema } from '@/lib/entitySchemas';

// Cookie only: deletes the file permanently, irreversible.
export const DELETE = route({
  access: 'cookie',
  summary: 'Delete an attachment permanently',
  params: z.object({ id: z.string(), attId: z.string() }),
  responses: { 200: SuccessSchema },
}, async ({ session, params, reply }) => {
  await deleteAttachment(params.id, params.attId, session.root);
  return reply(200, { success: true });
});
