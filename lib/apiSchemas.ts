import { z } from 'zod';
import { SYNC_ENTITY } from './constants';
import { TodoQuadrantInputSchema } from './quadrantAlias';
import { NOTE_SEARCH_DEFAULT_LIMIT, NOTE_SEARCH_MAX_LIMIT } from './noteSearchConstants';

// Request inputs of the API-key routes. route() (lib/apiRoute.ts) validates with
// them and the OpenAPI spec renders them, so the docs cannot drift from what a
// route accepts. `.describe()` texts end up in the spec verbatim.

export const CreateNoteSchema = z.object({
  title: z.string().min(1).describe('Note title'),
  content: z.string().describe('Markdown body'),
  tags: z.array(z.string()).optional().describe('Hierarchical, slash-separated tags, e.g. "corpus/projects/x"'),
  id: z.uuid().optional().describe('Client-chosen id for idempotent replay (rejected with an API key)'),
});

export const UpdateNoteSchema = z.object({
  title: z.string().min(1).optional(),
  content: z.string().optional().describe('Full Markdown body; replaces the current one'),
  tags: z.array(z.string()).optional().describe('Replaces the current tag list'),
  pinned: z.boolean().optional(),
});

const QUADRANT_DESCRIPTION = 'Column: "inbox" = "Eingang", "do" = "Erledigen" (at most 3 open)';

export const CreateTodoSchema = z.object({
  title: z.string().min(1),
  quadrant: TodoQuadrantInputSchema.describe(QUADRANT_DESCRIPTION),
  // Strict here, unlike the cache schema: a request has an author who can be told.
  order: z.number().optional().describe('Manual rank inside "Eingang"; omit to append'),
  description: z.string().optional(),
  dueDate: z.string().optional().describe('ISO date'),
  linkedNoteIds: z.array(z.string()).optional(),
  id: z.uuid().optional(),
});

export const UpdateTodoSchema = z.object({
  title: z.string().min(1).optional(),
  description: z.string().nullable().optional(),
  dueDate: z.string().nullable().optional(),
  linkedNoteIds: z.array(z.string()).nullable().optional(),
  quadrant: TodoQuadrantInputSchema.optional().describe(QUADRANT_DESCRIPTION),
  order: z.number().optional(),
  completed: z.boolean().optional().describe('true = done (ticked off); unrelated to the "do" column'),
});

// GET /api/notes/search. An over-large `limit` is clamped by searchNotes
// (lib/noteSearch.ts) to the maximum; a non-numeric one answers 400.
export const NoteSearchQuerySchema = z.object({
  q: z.string({ message: 'Query parameter q is required' }).trim().min(1, 'Query parameter q is required'),
  tag: z.string().optional().describe('Only notes on or under this tag'),
  limit: z.coerce
    .number()
    .optional()
    .describe(`Default ${String(NOTE_SEARCH_DEFAULT_LIMIT)}, capped at ${String(NOTE_SEARCH_MAX_LIMIT)}`),
});

// The optimistic-concurrency header of both PUT routes (lib/apiHelpers.ts findConflict).
export const ExpectedVersionHeaders = z.object({
  'X-Expected-UpdatedAt': z.string().optional().describe('updatedAt the change is based on; a mismatch answers 409'),
});

// The `[type]` path segment of the three trash routes. An enum, so `type` is
// narrowed for the branch that follows and a third entity type cannot be forgotten.
export const TrashTypeSchema = z.enum([SYNC_ENTITY.NOTE, SYNC_ENTITY.TODO], { message: 'Invalid trash item type' });

// `{id}` path segment, and the scope hook of route() for routes whose `{id}` is a
// live note (lib/apiRoute.ts scopedNote).
export const IdParams = z.object({ id: z.string() });
export const liveNoteScope = { trashed: false, id: (p: { id: string }) => p.id };
