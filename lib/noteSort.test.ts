import { describe, expect, test } from 'bun:test';
import { NOTE_SORT_DIR_DEFAULT, NOTE_SORT_FIELD_DEFAULT, NOTE_SORT_FIELDS, sortNotes } from './noteSort';
import type { NoteSummary } from './types';
import { byUpdatedAtDesc } from './utils';

function note(id: string, title: string, createdAt: string, updatedAt: string): NoteSummary {
  return { id, slug: id, title, createdAt, updatedAt, attachmentCount: 0, tags: [], pinned: false };
}

// Created and changed orders differ on purpose, so a field reading the wrong date fails.
const a = note('a', 'Beta', '2026-01-01T00:00:00.000Z', '2026-03-01T00:00:00.000Z');
const b = note('b', 'alpha', '2026-02-01T00:00:00.000Z', '2026-01-15T00:00:00.000Z');
const c = note('c', 'Gamma', '2026-03-01T00:00:00.000Z', '2026-02-01T00:00:00.000Z');
const ids = (notes: NoteSummary[]) => notes.map((n) => n.id);

describe('sortNotes', () => {
  test.each([
    ['updated', 'desc', ['a', 'c', 'b']],
    ['updated', 'asc', ['b', 'c', 'a']],
    ['created', 'desc', ['c', 'b', 'a']],
    ['created', 'asc', ['a', 'b', 'c']],
    ['title', 'asc', ['b', 'a', 'c']],
    ['title', 'desc', ['c', 'a', 'b']],
  ] as const)('%s %s', (field, dir, expected) => {
    expect(ids(sortNotes([b, c, a], field, dir))).toEqual([...expected]);
  });

  test('the defaults reproduce the server listing order', () => {
    const input = [b, c, a];
    expect(ids(sortNotes(input, NOTE_SORT_FIELD_DEFAULT, NOTE_SORT_DIR_DEFAULT))).toEqual(ids([...input].sort(byUpdatedAtDesc)));
  });

  test('names follow German collation: umlauts, case-insensitive, numeric', () => {
    const t = '2026-01-01T00:00:00.000Z';
    const titles = ['Zug', 'Notiz 10', 'Öl', 'apfel', 'Notiz 2', 'Ofen'];
    const sorted = sortNotes(titles.map((title, i) => note(String(i), title, t, t)), 'title', 'asc');
    expect(sorted.map((n) => n.title)).toEqual(['apfel', 'Notiz 2', 'Notiz 10', 'Ofen', 'Öl', 'Zug']);
  });

  test('equal names fall back to newest changed first in both directions', () => {
    const older = note('old', 'Gleich', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z');
    const newer = note('new', 'gleich', '2026-01-01T00:00:00.000Z', '2026-02-01T00:00:00.000Z');
    expect(ids(sortNotes([older, newer], 'title', 'asc'))).toEqual(['new', 'old']);
    expect(ids(sortNotes([older, newer], 'title', 'desc'))).toEqual(['new', 'old']);
  });

  test('leaves the input untouched', () => {
    const input = [b, c, a];
    sortNotes(input, 'title', 'asc');
    expect(ids(input)).toEqual(['b', 'c', 'a']);
  });
});

describe('NOTE_SORT_FIELDS shownDate', () => {
  test('rows show the creation date only while sorted by creation', () => {
    expect(NOTE_SORT_FIELDS.created.shownDate).toBe('createdAt');
    expect(NOTE_SORT_FIELDS.updated.shownDate).toBe('updatedAt');
    expect(NOTE_SORT_FIELDS.title.shownDate).toBe('updatedAt');
  });
});
