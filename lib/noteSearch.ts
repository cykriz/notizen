import { NOTE_SEARCH_DEFAULT_LIMIT, NOTE_SEARCH_MAX_LIMIT, NOTE_SEARCH_SNIPPET_CHARS } from './noteSearchConstants';
import { isNoteUnderPath } from './tagTree';
import type { NoteWithContent } from './fsNoteContent';
import type { z } from 'zod';
import type { NoteSearchHitSchema } from './entitySchemas';

type NoteSearchHit = z.infer<typeof NoteSearchHitSchema>;

interface Scored {
  note: NoteWithContent;
  tier: number;
  count: number;
}

// Ranking tiers: a title match beats a tag match beats a body-only match.
const TIER_TITLE = 3;
const TIER_TAG = 2;
const TIER_BODY = 1;

function countOccurrences(haystack: string, needle: string): number {
  let count = 0;
  let from = haystack.indexOf(needle);
  while (from !== -1) {
    count++;
    from = haystack.indexOf(needle, from + needle.length);
  }

  return count;
}

function snippetAround(content: string, needle: string): string {
  const flat = content.replace(/\s+/g, ' ').trim();
  const at = flat.toLowerCase().indexOf(needle);
  const half = Math.floor(NOTE_SEARCH_SNIPPET_CHARS / 2);
  const start = at === -1 ? 0 : Math.max(0, at - half);
  return flat.slice(start, start + NOTE_SEARCH_SNIPPET_CHARS);
}

function rankTier(inTitle: boolean, inTags: boolean): number {
  if (inTitle) {
    return TIER_TITLE;
  }

  return inTags ? TIER_TAG : TIER_BODY;
}

function compareScored(a: Scored, b: Scored): number {
  if (a.tier !== b.tier) {
    return b.tier - a.tier;
  }

  if (a.count !== b.count) {
    return b.count - a.count;
  }

  return b.note.updatedAt.localeCompare(a.note.updatedAt);
}

function toHit(note: NoteWithContent, needle: string): NoteSearchHit {
  return { id: note.id, title: note.title, tags: note.tags, updatedAt: note.updatedAt, snippet: snippetAround(note.content, needle) };
}

export function clampSearchLimit(limit: number | undefined): number {
  if (limit === undefined || !Number.isFinite(limit) || limit < 1) {
    return NOTE_SEARCH_DEFAULT_LIMIT;
  }

  return Math.min(Math.floor(limit), NOTE_SEARCH_MAX_LIMIT);
}

/**
 * Case-insensitive substring search over title, tags and body — server-side and
 * exact, unlike the palette's fuzzy rankByQuery (lib/commandSearch.ts), which
 * ranks titles/tags in the browser and returns no snippet. Returns short hits
 * instead of full bodies so a model's context stays small.
 */
export function searchNotes(
  notes: NoteWithContent[],
  query: string,
  opts: { tag?: string; limit?: number } = {},
): NoteSearchHit[] {
  const needle = query.trim().toLowerCase();
  if (needle === '') {
    return [];
  }

  const tag = opts.tag ?? '';
  const scored: Scored[] = [];
  for (const note of notes) {
    if (tag !== '' && !isNoteUnderPath(note, tag)) {
      continue;
    }

    const inTitle = note.title.toLowerCase().includes(needle);
    const inTags = note.tags.some((t) => t.toLowerCase().includes(needle));
    const count = countOccurrences(note.content.toLowerCase(), needle);
    if (!inTitle && !inTags && count === 0) {
      continue;
    }

    scored.push({ note, tier: rankTier(inTitle, inTags), count });
  }

  scored.sort(compareScored);

  return scored.slice(0, clampSearchLimit(opts.limit)).map(({ note }) => toHit(note, needle));
}

/**
 * List mode of the search route (no query): every note on or under `tag`, newest
 * first, as the same short hits — the snippet is then the start of the body.
 */
export function listNotesUnderTag(notes: NoteWithContent[], tag: string, limit?: number): NoteSearchHit[] {
  return notes
    .filter((note) => isNoteUnderPath(note, tag))
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    .slice(0, clampSearchLimit(limit))
    .map((note) => toHit(note, ''));
}
