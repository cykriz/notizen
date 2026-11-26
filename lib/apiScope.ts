import { API_TAG_SCOPE_ENV, AUTH_VIA } from './apiKeyConstants';
import { isCreatableTagPath, isNoteUnderPath, normalizeTagPath } from './tagTree';
import type { AuthVia, NoteSummary } from './types';

// Tag scope of the API key: the key only sees notes with a tag on or under the
// configured top-level tag. Pure functions — no Next, no filesystem — so the
// session helpers (lib/apiSession.ts) and bun tests share them.

interface ScopeCtx {
  via: AuthVia;
}

/** The configured scope tag, normalized. Unset or invalid → '' (no note access). */
export function getApiTagScope(): string {
  const scope = normalizeTagPath(process.env[API_TAG_SCOPE_ENV] ?? '');
  return isCreatableTagPath(scope) ? scope : '';
}

/** The only scope predicate. An empty scope admits nothing (fail-closed). */
export function isNoteInScope(note: Pick<NoteSummary, 'tags'>, scope: string): boolean {
  return scope !== '' && isNoteUnderPath(note, scope);
}

/** Cookie sessions see everything; key sessions only notes in scope. */
export function filterNotesForCtx<T extends Pick<NoteSummary, 'tags'>>(ctx: ScopeCtx, notes: T[]): T[] {
  if (ctx.via === AUTH_VIA.COOKIE) {
    return notes;
  }

  const scope = getApiTagScope();
  return notes.filter((n) => isNoteInScope(n, scope));
}

function normalizeTagList(tags: string[]): string[] {
  const normalized = tags.map(normalizeTagPath).filter(isCreatableTagPath);
  return [...new Set(normalized)];
}

export class ScopeInputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ScopeInputError';
  }
}

/**
 * Applies the scope to a key-written note body (POST, or PUT carrying `tags`):
 * normalizes the tags and adds the scope tag when none lies in scope, so a key
 * write can neither create a note outside the scope nor tag one out of it.
 * A key POST with `id` is rejected: createNote's idempotent replay would return
 * an existing — possibly out-of-scope — note (lib/fsNotes.ts createNote).
 */
export function scopeNoteInput<T extends { tags?: string[]; id?: string }>(
  ctx: ScopeCtx,
  body: T,
  { isCreate }: { isCreate: boolean },
): T {
  if (ctx.via === AUTH_VIA.COOKIE) {
    return body;
  }

  if (isCreate && body.id !== undefined) {
    throw new ScopeInputError('id is not accepted with an API key');
  }

  if (!isCreate && body.tags === undefined) {
    return body;
  }

  const scope = getApiTagScope();
  if (scope === '') {
    throw new ScopeInputError('No API tag scope configured');
  }

  const tags = normalizeTagList(body.tags ?? []);
  return { ...body, tags: isNoteInScope({ tags }, scope) ? tags : [...tags, scope] };
}
