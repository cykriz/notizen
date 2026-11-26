import { z } from 'zod';
import { TodoQuadrantInputSchema } from './quadrantAlias';
import { ConflictResponseSchema, NoteResponseSchema, TodoResponseSchema } from './schemas';
import { NOTE_SEARCH_SNIPPET_CHARS } from './noteSearchConstants';

// Request bodies of the API-key routes — one source for route validation AND the
// OpenAPI spec (lib/openapi*.ts), so the docs cannot drift from what a route
// accepts. `.describe()` texts end up in the spec verbatim.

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

// What checkConflict (lib/apiHelpers.ts) actually returns on 409: the full
// current entity. ConflictResponseSchema only pins `updatedAt` for the client.
export const NoteConflictSchema = ConflictResponseSchema.extend({ serverVersion: NoteResponseSchema });
export const TodoConflictSchema = ConflictResponseSchema.extend({ serverVersion: TodoResponseSchema });

// One hit of GET /api/notes/search (lib/noteSearch.ts derives its type from this).
export const NoteSearchHitSchema = z.object({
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

export type NoteSearchHit = z.infer<typeof NoteSearchHitSchema>;
