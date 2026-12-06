import * as health from '@/app/api/health/route';
import * as help from '@/app/api/help/route';
import * as notes from '@/app/api/notes/route';
import * as note from '@/app/api/notes/[id]/route';
import * as attachments from '@/app/api/notes/[id]/attachments/route';
import * as attachment from '@/app/api/notes/[id]/attachments/[attId]/route';
import * as download from '@/app/api/notes/[id]/attachments/[attId]/download/route';
import * as search from '@/app/api/notes/search/route';
import * as openapi from '@/app/api/openapi.json/route';
import * as paperlessDocuments from '@/app/api/paperless/documents/route';
import * as paperlessDocument from '@/app/api/paperless/documents/[id]/route';
import * as paperlessFile from '@/app/api/paperless/documents/[id]/[variant]/route';
import * as todos from '@/app/api/todos/route';
import * as todo from '@/app/api/todos/[id]/route';
import * as trash from '@/app/api/trash/route';
import * as trashType from '@/app/api/trash/[type]/route';
import * as trashItem from '@/app/api/trash/[type]/[id]/route';
import * as restore from '@/app/api/trash/[type]/[id]/restore/route';
import * as settings from '@/app/api/user/settings/route';

// Every API route module under its OpenAPI path template. lib/openapi.ts reads the
// route() contracts from here; lib/apiContract.test.ts checks this map against the
// files on disk. The modules are namespaces read lazily (at spec-build time), so the
// cycle openapi.json route → lib/openapi → this file → openapi.json route is harmless.
export const API_ROUTES: Record<string, Record<string, unknown>> = {
  '/api/health': health,
  '/api/help': help,
  '/api/notes': notes,
  '/api/notes/search': search,
  '/api/notes/{id}': note,
  '/api/notes/{id}/attachments': attachments,
  '/api/notes/{id}/attachments/{attId}': attachment,
  '/api/notes/{id}/attachments/{attId}/download': download,
  '/api/openapi.json': openapi,
  '/api/paperless/documents': paperlessDocuments,
  '/api/paperless/documents/{id}': paperlessDocument,
  '/api/paperless/documents/{id}/{variant}': paperlessFile,
  '/api/todos': todos,
  '/api/todos/{id}': todo,
  '/api/trash': trash,
  '/api/trash/{type}': trashType,
  '/api/trash/{type}/{id}': trashItem,
  '/api/trash/{type}/{id}/restore': restore,
  '/api/user/settings': settings,
};
