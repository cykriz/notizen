import { z } from 'zod';
import { route } from '@/lib/apiRoute';
import { getApiTagScope } from '@/lib/apiScope';
import { buildOpenApiSpec } from '@/lib/openapi';

// The self-description an API client reads first (see the notizen-api skill).
export const GET = route({
  access: 'key',
  summary: 'This document',
  responses: { 200: z.record(z.string(), z.unknown()) },
}, ({ reply }) => reply(200, buildOpenApiSpec(getApiTagScope())));
