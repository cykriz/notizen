import { describe, expect, test } from 'bun:test';

import { clampSearchLimit, listNotesUnderTag, searchNotes } from './noteSearch';
import { NOTE_SEARCH_DEFAULT_LIMIT, NOTE_SEARCH_MAX_LIMIT } from './noteSearchConstants';
import type { NoteWithContent } from './fsNoteContent';

function note(id: string, over: Partial<NoteWithContent> = {}): NoteWithContent {
  return { id, title: `Note ${id}`, tags: [], updatedAt: '2026-01-01T00:00:00.000Z', content: '', ...over };
}

describe('searchNotes', () => {
  test('ranks title over tag over body', () => {
    const notes = [
      note('body', { content: 'about Budget planning' }),
      note('tag', { tags: ['corpus/budget'] }),
      note('title', { title: 'Budget 2027' }),
    ];
    expect(searchNotes(notes, 'budget').map((h) => h.id)).toEqual(['title', 'tag', 'body']);
  });

  test('is case-insensitive and ranks more body matches higher', () => {
    const notes = [note('one', { content: 'KPI' }), note('three', { content: 'kpi kpi Kpi' })];
    expect(searchNotes(notes, 'Kpi').map((h) => h.id)).toEqual(['three', 'one']);
  });

  test('the snippet contains the match, without the full body', () => {
    const content = `${'x '.repeat(500)}the needle here ${'y '.repeat(500)}`;
    const [hit] = searchNotes([note('n', { content })], 'needle');
    expect(hit.snippet).toContain('needle');
    expect(hit.snippet.length).toBeLessThan(content.length);
  });

  test('filters by tag on or under the given path', () => {
    const notes = [note('a', { tags: ['corpus/a'], content: 'q' }), note('b', { tags: ['other'], content: 'q' })];
    expect(searchNotes(notes, 'q', { tag: 'corpus' }).map((h) => h.id)).toEqual(['a']);
  });

  test('an empty query finds nothing', () => {
    expect(searchNotes([note('a', { content: 'x' })], '  ')).toEqual([]);
  });

  test('limit defaults and is capped', () => {
    expect(clampSearchLimit(undefined)).toBe(NOTE_SEARCH_DEFAULT_LIMIT);
    expect(clampSearchLimit(Number.NaN)).toBe(NOTE_SEARCH_DEFAULT_LIMIT);
    expect(clampSearchLimit(100)).toBe(NOTE_SEARCH_MAX_LIMIT);
    const many = Array.from({ length: 80 }, (_, i) => note(String(i), { content: 'hit' }));
    expect(searchNotes(many, 'hit', { limit: 100 })).toHaveLength(NOTE_SEARCH_MAX_LIMIT);
  });
});

describe('listNotesUnderTag', () => {
  test('lists only notes on or under the tag, newest first, snippet = body start', () => {
    const notes = [
      note('old', { tags: ['corpus/skills'], updatedAt: '2026-01-01T00:00:00.000Z', content: 'Old prompt' }),
      note('new', { tags: ['corpus/skills/x'], updatedAt: '2026-02-01T00:00:00.000Z', content: 'New prompt' }),
      note('other', { tags: ['corpus/eingang'], content: 'Not a skill' }),
    ];
    const hits = listNotesUnderTag(notes, 'corpus/skills');
    expect(hits.map((h) => h.id)).toEqual(['new', 'old']);
    expect(hits[0].snippet).toBe('New prompt');
  });

  test('limit defaults and is capped', () => {
    const many = Array.from({ length: 80 }, (_, i) => note(String(i), { tags: ['t'] }));
    expect(listNotesUnderTag(many, 't')).toHaveLength(NOTE_SEARCH_DEFAULT_LIMIT);
    expect(listNotesUnderTag(many, 't', 100)).toHaveLength(NOTE_SEARCH_MAX_LIMIT);
  });
});
