import { z } from 'zod';
import { CreateNoteSchema, NoteConflictSchema, NoteSearchHitSchema, UpdateNoteSchema } from './apiSchemas';
import { NoteResponseSchema, NoteSummarySchema, TrashResponseSchema } from './schemas';
import { NOTE_SEARCH_DEFAULT_LIMIT, NOTE_SEARCH_MAX_LIMIT } from './noteSearchConstants';
import { ERROR_RESPONSES, jsonBody, jsonResponse, pathParams, type PathDocs } from './openapiHelpers';

const AttachmentSchema = NoteResponseSchema.shape.attachments.element;

const NOTE = '/api/notes/{id}';
const ATTACHMENTS = '/api/notes/{id}/attachments';
const DOWNLOAD = '/api/notes/{id}/attachments/{attId}/download';
const RESTORE = '/api/trash/{type}/{id}/restore';

export const NOTE_PATHS: PathDocs = {
  '/api/notes': {
    get: {
      summary: 'List notes in scope (no bodies) — prefer /api/notes/search',
      responses: { 200: jsonResponse('Note summaries', z.array(NoteSummarySchema)), ...ERROR_RESPONSES },
    },
    post: {
      summary: 'Create a note; the scope tag is added when no tag lies in scope',
      requestBody: jsonBody(CreateNoteSchema),
      responses: { 201: jsonResponse('Created note', NoteResponseSchema), ...ERROR_RESPONSES },
    },
  },
  '/api/notes/search': {
    get: {
      summary: 'Full-text search over title, tags and body; returns short hits, not bodies',
      description: 'Ranking: title match > tag match > body match, then match count, then newest.',
      parameters: [
        { name: 'q', in: 'query', required: true, schema: { type: 'string' } },
        { name: 'tag', in: 'query', required: false, schema: { type: 'string' }, description: 'Only notes on or under this tag' },
        {
          name: 'limit',
          in: 'query',
          required: false,
          schema: { type: 'integer', default: NOTE_SEARCH_DEFAULT_LIMIT, maximum: NOTE_SEARCH_MAX_LIMIT },
        },
      ],
      responses: { 200: jsonResponse('Search hits', z.array(NoteSearchHitSchema)), ...ERROR_RESPONSES },
    },
  },
  [NOTE]: {
    get: {
      summary: 'Get a note with body and attachments',
      parameters: pathParams(NOTE),
      responses: { 200: jsonResponse('Note', NoteResponseSchema), ...ERROR_RESPONSES },
    },
    put: {
      summary: 'Update a note; send X-Expected-UpdatedAt to detect concurrent edits',
      description:
        'On 409 the body carries the current note in serverVersion: re-apply the change to it and retry once. '
        + 'Removing an attachment link from the content deletes that file permanently.',
      parameters: [
        ...pathParams(NOTE),
        { name: 'X-Expected-UpdatedAt', in: 'header', required: false, schema: { type: 'string' } },
      ],
      requestBody: jsonBody(UpdateNoteSchema),
      responses: {
        200: jsonResponse('Updated note', NoteResponseSchema),
        409: jsonResponse('Conflict', NoteConflictSchema),
        ...ERROR_RESPONSES,
      },
    },
    delete: {
      summary: 'Move a note to the trash (restorable)',
      parameters: pathParams(NOTE),
      responses: { 200: jsonResponse('Moved to trash'), ...ERROR_RESPONSES },
    },
  },
  [ATTACHMENTS]: {
    get: {
      summary: 'List attachments of a note',
      parameters: pathParams(ATTACHMENTS),
      responses: { 200: jsonResponse('Attachments', z.array(AttachmentSchema)), ...ERROR_RESPONSES },
    },
    post: {
      summary: 'Upload an attachment (multipart/form-data, field "file")',
      parameters: pathParams(ATTACHMENTS),
      requestBody: {
        required: true,
        content: {
          'multipart/form-data': {
            schema: { type: 'object', properties: { file: { type: 'string', format: 'binary' } }, required: ['file'] },
          },
        },
      },
      responses: { 201: jsonResponse('Stored attachment', AttachmentSchema), ...ERROR_RESPONSES },
    },
  },
  [DOWNLOAD]: {
    get: {
      summary: 'Download an attachment (supports Range requests)',
      parameters: pathParams(DOWNLOAD),
      responses: { 200: { description: 'File bytes' }, 206: { description: 'Partial content' }, ...ERROR_RESPONSES },
    },
  },
  '/api/trash': {
    get: {
      summary: 'List trashed notes (in scope) and todos; expired entries are purged first',
      responses: { 200: jsonResponse('Trash', TrashResponseSchema), ...ERROR_RESPONSES },
    },
  },
  [RESTORE]: {
    post: {
      summary: 'Restore a trashed note or todo; type is "note" or "todo"',
      parameters: pathParams(RESTORE),
      responses: { 200: jsonResponse('Restored'), ...ERROR_RESPONSES },
    },
  },
};
