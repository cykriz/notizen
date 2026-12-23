// INVARIANT: no DOM globals in this file. It is reachable from worker/ — via
// @/lib/constants (sw.ts, swWarm.ts, swStrategies.ts, swNavigation.ts) and directly from
// worker/swPrecache.ts — and worker/tsconfig.json has lib: ["webworker",
// "esnext"] on purpose, so the service worker never gets window/document types.
// A DOM reference here fails `bun run typecheck` (the worker project), which is
// exactly how `SpeechSynthesisVoice` used to sit here unnoticed. DOM-typed
// shapes belong in a leaf module the SW cannot reach — see lib/ttsTypes.ts.
// The entity types below are `z.infer` of the strict server schemas: those imports
// are type-only (`import type`), so zod's typings join the worker's type program
// but no zod code reaches the service worker bundle. lib/entitySchemas.ts is a
// leaf and never imports this file at runtime.
import type { z } from 'zod';
import type {
  ApiAttachmentSchema,
  ApiNoteSchema,
  ApiNoteSummarySchema,
  ApiTodoSchema,
  ApiTrashResponseSchema,
  ApiUserSettingsSchema,
} from './entitySchemas';

export type NoteSummary = z.infer<typeof ApiNoteSummarySchema>;
export type Attachment = z.infer<typeof ApiAttachmentSchema>;
export type Note = z.infer<typeof ApiNoteSchema>;

export type PreviewMode = 'edit' | 'preview';

// TodoQuadrant is derived from a const value via `typeof`, so the type lives next
// to that value. Re-exported here (unlike the read-aloud types, which moved to
// lib/ttsTypes.ts) for two reasons: this file uses it itself below — in Todo —
// so the import exists either way, and lib/constants.ts is already in the
// service worker's type program and DOM-free, so the edge costs nothing.
import type { TodoQuadrant } from './constants';
export type { TodoQuadrant };

// Same reasoning for TodoColumnKey, derived from TODO_COLUMN in lib/todoColumns.ts.
import type { TodoColumnKey } from './todoColumns';
import type { DOCUMENTS_STATUS, PAPERLESS_VARIANT } from './paperlessConstants';
export type { TodoColumnKey };

// And for TodoSectionKey, derived from TODO_SECTION in lib/todoSections.ts.
export type { TodoSectionKey } from './todoSections';

export type SyncEntityType = 'note' | 'todo';
export type SyncAction = 'create' | 'update' | 'delete';

// Why a queued mutation was abandoned.
//   'server-error'  — transient marker on a still-PENDING entry after a retryable
//                     (5xx) attempt; never a terminal state.
//   'max-retries'   — SYNC_MAX_RETRIES attempts spent.
//   'non-retryable' — the server answered with a definitive non-5xx error.
//   'not-recorded'  — the entry could not be written to the failed queue at all
//                     (localStorage full); it stays at the head of the pending
//                     queue as the surviving record. See addToFailedSync.
export type SyncFailureReason = 'server-error' | 'max-retries' | 'non-retryable' | 'not-recorded';

// Snapshot of the last failed replay attempt. Optional throughout: entries
// persisted by older builds carry no `failure`, so every consumer must handle
// `undefined`. Read defensively — getFailedSyncQueue casts without validating.
export interface SyncFailureInfo {
  reason: SyncFailureReason;
  // HTTP status of the rejecting response. Absent when no response arrived.
  status?: number;
  // Response body, trimmed to SYNC_ERROR_BODY_MAX. Diagnostic only — the
  // user-facing German text is derived from `status`, never from this.
  message?: string;
  failedAt: string;
  // Attempts actually made. NOT retryCount + 1 on the max-retries path: the
  // give-up check sits before the replay, so the last counted attempt never ran.
  attempts: number;
}

// One column of the todo board. `key` is a TodoColumnKey, not a TodoQuadrant:
// "Erledigt" is derived from `completed` and has no persisted counterpart.
// `icon` stays out of `label` so `label` remains plain text for the dialog's
// Select (and for the exact-text assertions in the e2e suite).
export interface TodoColumnMeta {
  key: TodoColumnKey;
  icon: string;
  label: string;
  description: string;
  limit?: number;
}

// `trashedAt` is the stored soft-delete flag (set when the todo moves to the trash).
// listTodos/getTodo hide entries carrying it, so it never reaches an API response
// outside /api/trash or the active client cache.
export type Todo = z.infer<typeof ApiTodoSchema> & { trashedAt?: string };

// Items in the trash always carry a trashedAt timestamp (used for display + auto-purge).
export type TrashedNote = NoteSummary & { trashedAt: string };
export type TrashedTodo = Todo & { trashedAt: string };

export type UserSettings = z.infer<typeof ApiUserSettingsSchema>;

// What the service worker still lacks after a precache check + repair pass.
// Shared by worker/swPrecache.ts and lib/ensurePrecache.ts so the page can log
// and assert on the same shape the SW produces. All-zero/empty = healthy.
export interface PrecacheReport {
  // Pathnames from SW_PRECACHE_PATHS that are absent from the pages cache.
  missingPages: string[];
  // Build assets from the serwist manifest absent from the static cache.
  missingStatic: number;
}

export type TrashResponse = z.infer<typeof ApiTrashResponseSchema>;

// How a request authenticated: the session cookie (the app itself) or the API key
// (external clients such as Claude). See lib/requestAuth.ts and AUTH_VIA.
export type AuthVia = 'cookie' | 'apiKey';

export interface AuthIdentity {
  username: string;
  via: AuthVia;
}

export type DocumentsStatus = (typeof DOCUMENTS_STATUS)[keyof typeof DOCUMENTS_STATUS];
export type DocumentVariant = (typeof PAPERLESS_VARIANT)[keyof typeof PAPERLESS_VARIANT];
