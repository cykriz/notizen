import { z } from 'zod';
import { route } from '@/lib/apiRoute';
import { HEALTH_APP } from '@/lib/fetchHealth';

// POST instead of GET so the service worker doesn't cache the response.
// SW only caches GET requests — POST always goes to the network.
export const POST = route({
  access: 'public',
  summary: 'Liveness probe of this app',
  responses: { 200: z.strictObject({ app: z.literal(HEALTH_APP) }) },
}, ({ reply }) => reply(200, { app: HEALTH_APP }));
