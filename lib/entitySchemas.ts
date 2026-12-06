import { z } from 'zod';
import { QUADRANT_KEYS } from './constants';
import { NOTE_SEARCH_SNIPPET_CHARS } from './noteSearchConstants';

// What the server SENDS, strict: route() (lib/apiRoute.ts) checks every outgoing
// body against these, the OpenAPI spec renders them, and lib/types.ts derives the
// entity types from them. The client cache (lib/schemas.ts) derives tolerant
// versions from the same shapes — it reads data written by older builds.
// Leaf module: lib/types.ts reaches it type-only, also from the worker project.

export const ApiAttachmentSchema = z.strictObject({
  id: z.string(),
  originalName: z.string(),
  mimeType: z.string(),
  size: z.number(),
  relativePath: z.string(),
});

export const ApiNoteSummarySchema = z.strictObject({
  id: z.string(),
  slug: z.string(),
  title: z.string(),
  createdAt: z.string(),
  updatedAt: z.string(),
  attachmentCount: z.number(),
  tags: z.array(z.string()),
  pinned: z.boolean(),
});

export const ApiNoteSchema = ApiNoteSummarySchema.extend({
  content: z.string(),
  attachments: z.array(ApiAttachmentSchema),
});

// GET /api/notes/{id} with head/section: the part in `excerpt`, and no `content` —
// so a client that PUTs the object back cannot replace the body with the excerpt.
export const ApiNoteExcerptSchema = ApiNoteSchema.omit({ content: true }).extend({
  excerpt: z.string().describe('The requested part of the body (section, then head) — not the full body'),
  truncated: z.boolean().describe('true = the full body is longer than the excerpt'),
});

// The UI names of the quadrant values — in requests AND responses, so a client
// reading a list knows which column "do" is.
export const QUADRANT_DESCRIPTION = 'Column: "inbox" = "Eingang", "do" = "Erledigen" (at most 3 open)';
export const COMPLETED_DESCRIPTION = 'true = done (ticked off); unrelated to the "do" column';

export const ApiTodoSchema = z.strictObject({
  id: z.string(),
  title: z.string(),
  description: z.string().optional(),
  dueDate: z.string().optional(),
  linkedNoteIds: z.array(z.string()).optional(),
  quadrant: z.enum(QUADRANT_KEYS).describe(QUADRANT_DESCRIPTION),
  completed: z.boolean().describe(COMPLETED_DESCRIPTION),
  // Manual rank inside "Eingang", fractional so one drag is one write. A row without
  // one ranks by createdAt (lib/todoOrder.ts).
  order: z.number().optional(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

// Stamped on an item when it moves to the trash.
export const trashedAt = { trashedAt: z.string() };
export const ApiTrashResponseSchema = z.strictObject({
  retentionDays: z.number(),
  notes: z.array(ApiNoteSummarySchema.extend(trashedAt)),
  todos: z.array(ApiTodoSchema.extend(trashedAt)),
});

export const ApiUserSettingsSchema = z.strictObject({ retentionDays: z.number() });

export const ErrorSchema = z.strictObject({ error: z.string() });
export const SuccessSchema = z.strictObject({ success: z.literal(true) });

// The 409 of a PUT: the full current entity, so the client can re-apply its change.
export const NoteConflictSchema = z.strictObject({ error: z.literal('conflict'), serverVersion: ApiNoteSchema });
export const TodoConflictSchema = z.strictObject({ error: z.literal('conflict'), serverVersion: ApiTodoSchema });

// One hit of GET /api/notes/search (lib/noteSearch.ts).
export const NoteSearchHitSchema = z.strictObject({
  id: z.string(),
  title: z.string(),
  tags: z.array(z.string()),
  updatedAt: z.string(),
  snippet: z
    .string()
    .describe(
      `About ${String(NOTE_SEARCH_SNIPPET_CHARS)} characters of body text around the first body match, `
      + 'else the start of the body',
    ),
});
