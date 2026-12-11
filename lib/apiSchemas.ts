import { z } from 'zod';
import { IF_NONE_MATCH } from './apiKeyConstants';
import { SYNC_ENTITY } from './constants';
import { TodoQuadrantInputSchema } from './quadrantAlias';
import { NOTE_SEARCH_DEFAULT_LIMIT, NOTE_SEARCH_MAX_LIMIT } from './noteSearchConstants';
import { ApiTodoSchema, COMPLETED_DESCRIPTION, QUADRANT_DESCRIPTION } from './entitySchemas';
import { normalizeTagPath } from './tagTree';

// Request inputs of the API-key routes. route() (lib/apiRoute.ts) validates with
// them and the OpenAPI spec renders them, so the docs cannot drift from what a
// route accepts. `.describe()` texts end up in the spec verbatim.

export const CreateNoteSchema = z.object({
  title: z.string().min(1).describe('Note title'),
  content: z.string().describe('Markdown body. Internal links: `[label](/notes/<id>)`; `[[Title]]` is converted when the title is unique among visible notes'),
  tags: z.array(z.string()).optional().describe('Hierarchical, slash-separated tags, e.g. "corpus/projects/x"'),
  id: z.uuid().optional().describe('Client-chosen id for idempotent replay (rejected with an API key)'),
});

export const UpdateNoteSchema = z.object({
  title: z.string().min(1).optional(),
  content: z.string().optional().describe('Full Markdown body; replaces the current one; links as on create'),
  tags: z.array(z.string()).optional().describe('Replaces the current tag list'),
  pinned: z.boolean().optional(),
});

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
  completed: z.boolean().optional().describe(COMPLETED_DESCRIPTION),
});

// GET /api/notes/search. Without q it is the list mode (lib/noteSearch.ts
// listNotesUnderTag), which needs a tag. An over-large `limit` is clamped to the
// maximum; a non-numeric one answers 400.
export const NoteSearchQuerySchema = z.object({
  q: z
    .string()
    .trim()
    .min(1, 'Query parameter q must not be empty')
    .optional()
    .describe('Search text; omit it to list every note under `tag` (list mode)'),
  tag: z.string().optional().describe('Only notes on or under this tag (full path); required without q'),
  limit: z.coerce
    .number()
    .optional()
    .describe(`Default ${String(NOTE_SEARCH_DEFAULT_LIMIT)}, capped at ${String(NOTE_SEARCH_MAX_LIMIT)}`),
}).refine((query) => query.q !== undefined || normalizeTagPath(query.tag ?? '') !== '', {
  message: 'Query parameter q or tag is required',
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
// Multipart body of every upload route: one file under the key "file".
export const FileUploadForm = z.object({ file: z.file({ message: "No file provided. Send as multipart/form-data with key 'file'" }) });
export const liveNoteScope = { trashed: false, id: (p: { id: string }) => p.id };

// A single-range `Range` header — the streaming routes (attachment download, paperless files).
export const RangeHeaders = z.object({ Range: z.string().optional().describe('Single byte range, e.g. "bytes=0-1023"') });

// Conditional GET (lib/apiEtag.ts): declaring this header is what turns ETag/304 on.
export const EtagHeaders = z.object({
  [IF_NONE_MATCH]: z.string().optional().describe('ETag of the copy you already have; unchanged → 304 without body'),
});

// GET /api/notes/{id}: read part of a note (lib/noteSection.ts). Without either the
// reply is the full note, as before.
export const NoteReadQuerySchema = z.object({
  head: z.coerce.number().int().min(1).optional()
    .describe('Only the first <head> characters of the body (applied after section); the reply then carries `excerpt` instead of `content`'),
  section: z.string().trim().min(1).optional()
    .describe('Only the part under this heading (case-insensitive, first match) up to the next heading of the same or a higher level; '
      + 'the reply then carries `excerpt` instead of `content`. An unknown heading answers 400 "Section not found"'),
});

// GET /api/todos filters. `fields` is applied after the full list passed its schema
// (route() project), so the declared 200 stays the strict Todo[].
const TODO_FIELDS = ApiTodoSchema.keyof().options;
export const TodoListQuerySchema = z.object({
  quadrant: TodoQuadrantInputSchema.optional().describe(`Only todos in this column. ${QUADRANT_DESCRIPTION}`),
  completed: z.enum(['true', 'false']).optional().describe(`Only done (true) or open (false) todos; ${COMPLETED_DESCRIPTION}`),
  fields: z.string().optional()
    .refine((value) => value === undefined || value.split(',').every((f) => (TODO_FIELDS as string[]).includes(f.trim())), 'Unknown field in fields')
    .describe(`Comma-separated fields to return, e.g. "title,quadrant"; each todo then holds only id plus these. One of: ${TODO_FIELDS.join(', ')}`),
});
