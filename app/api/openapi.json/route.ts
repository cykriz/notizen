import { z } from 'zod';
import { route } from '@/lib/apiRoute';
import { getApiTagScope } from '@/lib/apiScope';
import { EtagHeaders } from '@/lib/apiSchemas';
import { buildOpenApiSpec } from '@/lib/openapi';

// The full spec; GET /api/help renders the compact text a client reads first from it.
export const GET = route({
  access: 'key',
  summary: 'This document',
  headers: EtagHeaders,
  responses: { 200: z.record(z.string(), z.unknown()) },
}, ({ reply }) => reply(200, buildOpenApiSpec(getApiTagScope())));
