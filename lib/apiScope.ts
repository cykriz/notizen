import { getApiKeyConfig } from './apiKeyConfig';
import { API_TAG_SCOPE_ENV, AUTH_VIA } from './apiKeyConstants';
import { isCreatableTagPath, isNoteUnderPath, normalizeTagPath, type TagNode } from './tagTree';
import type { AuthVia, NoteSummary } from './types';

// Tag scope of the API key: the key only sees notes with a tag on or under the
// configured top-level tag. Pure functions — no Next, no filesystem — so the
// session helpers (lib/apiSession.ts) and bun tests share them.

interface ScopeCtx {
  via: AuthVia;
  // The note a key PUT targets, loaded by route()'s scope check (lib/apiSession.ts).
  note?: Pick<NoteSummary, 'tags'>;
}

/** The configured scope tag, normalized. Unset or invalid → '' (no note access). */
export function getApiTagScope(): string {
  const scope = normalizeTagPath(process.env[API_TAG_SCOPE_ENV] ?? '');
  return isCreatableTagPath(scope) ? scope : '';
}

/**
 * The scope tag the sidebar highlights for `username`, or '' (no highlight). Only
 * the key's own user gets it, and only while the key is usable: docker-compose
 * defaults the scope even with no key set, so the scope alone says nothing.
 */
export function getUiTagScope(username: string): string {
  return getApiKeyConfig()?.username === username ? getApiTagScope() : '';
}

/** Whether a tag-tree node is the scope folder — exact, like isNoteInScope, so the
 *  highlight never marks a folder the key cannot reach. */
export function isScopeNode(node: Pick<TagNode, 'fullPath'>, scope: string): boolean {
  return scope !== '' && node.fullPath === scope;
}

/** Moves the scope folder to the front; the order of every other node is kept. */
export function scopeFirst(nodes: TagNode[], scope: string): TagNode[] {
  const index = nodes.findIndex((n) => isScopeNode(n, scope));
  return index <= 0 ? nodes : [nodes[index], ...nodes.slice(0, index), ...nodes.slice(index + 1)];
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
 * Applies the scope to a key-written note body (POST, or PUT carrying `tags`) so AI
 * tags never mix with the user's own: tags are normalized; a tag the note already
 * carries (ctx.note, matched on its normalized form) keeps its stored spelling; a tag
 * on or under the scope stays; every other tag is moved under it (`privat/x` →
 * `<scope>/privat/x`). Duplicates go (first spelling wins), and if no tag lies in
 * scope — only old personal tags left — the scope tag is added, so a key write never
 * drops a note out of the scope. A key POST with `id` is rejected: createNote's
 * idempotent replay would return an existing — possibly out-of-scope — note
 * (lib/fsNotes.ts createNote).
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

  const existing = new Map((ctx.note?.tags ?? []).map((t) => [normalizeTagPath(t), t]));
  const tags = new Map<string, string>();
  for (const tag of normalizeTagList(body.tags ?? [])) {
    const placed = existing.get(tag) ?? (isNoteInScope({ tags: [tag] }, scope) ? tag : `${scope}/${tag}`);
    const key = normalizeTagPath(placed);
    if (!tags.has(key)) {
      tags.set(key, placed);
    }
  }

  const list = [...tags.values()];
  return { ...body, tags: isNoteInScope({ tags: list }, scope) ? list : [...list, scope] };
}
