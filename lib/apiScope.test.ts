import { afterEach, describe, expect, test } from 'bun:test';

import { API_KEY_ENV, API_KEY_MIN_LENGTH, API_TAG_SCOPE_ENV, API_USER_ENV, AUTH_VIA } from './apiKeyConstants';
import {
  ScopeInputError,
  filterNotesForCtx,
  getApiTagScope,
  getUiTagScope,
  isNoteInScope,
  scopeFirst,
  scopeNoteInput,
} from './apiScope';
import type { TagNode } from './tagTree';

const node = (fullPath: string): TagNode => ({ segment: fullPath, fullPath, noteCount: 1, children: [] });
const paths = (nodes: TagNode[]): string[] => nodes.map((n) => n.fullPath);

const KEY = { via: AUTH_VIA.API_KEY };
const COOKIE = { via: AUTH_VIA.COOKIE };

interface Body {
  tags?: string[];
  id?: string;
  title?: string;
}

const body = (b: Body): Body => b;

describe('apiScope', () => {
  afterEach(() => {
    process.env[API_TAG_SCOPE_ENV] = '';
    process.env[API_KEY_ENV] = '';
    process.env[API_USER_ENV] = '';
  });

  test('scopeFirst: scope node leads, the rest keeps its order', () => {
    const nodes = ['a', 'b', 'corpus', 'z'].map(node);
    expect(paths(scopeFirst(nodes, 'corpus'))).toEqual(['corpus', 'a', 'b', 'z']);
    expect(paths(scopeFirst(['a/b', 'a/ki'].map(node), 'a/ki'))).toEqual(['a/ki', 'a/b']);
    // Exact like isNoteInScope: the key cannot reach `Corpus`, so it is not the scope folder.
    expect(paths(scopeFirst(['a', 'Corpus'].map(node), 'corpus'))).toEqual(['a', 'Corpus']);
  });

  test('scopeFirst: empty or absent scope leaves the list untouched', () => {
    const nodes = ['a', 'b'].map(node);
    expect(scopeFirst(nodes, '')).toBe(nodes);
    expect(scopeFirst(nodes, 'corpus')).toBe(nodes);
  });

  test('getUiTagScope: only for the key user, only with a usable key', () => {
    process.env[API_TAG_SCOPE_ENV] = 'corpus';
    process.env[API_USER_ENV] = 'simon';
    expect(getUiTagScope('simon')).toBe('');
    process.env[API_KEY_ENV] = 'x'.repeat(API_KEY_MIN_LENGTH - 1);
    expect(getUiTagScope('simon')).toBe('');
    process.env[API_KEY_ENV] = 'x'.repeat(API_KEY_MIN_LENGTH);
    expect(getUiTagScope('simon')).toBe('corpus');
    expect(getUiTagScope('anna')).toBe('');
  });

  test('isNoteInScope: on or under the scope tag only', () => {
    expect(isNoteInScope({ tags: ['corpus'] }, 'corpus')).toBe(true);
    expect(isNoteInScope({ tags: ['privat', 'corpus/a/b'] }, 'corpus')).toBe(true);
    expect(isNoteInScope({ tags: ['corpusx'] }, 'corpus')).toBe(false);
    expect(isNoteInScope({ tags: ['privat'] }, 'corpus')).toBe(false);
  });

  test('an empty scope admits nothing (fail-closed)', () => {
    expect(isNoteInScope({ tags: ['corpus'] }, '')).toBe(false);
    expect(filterNotesForCtx(KEY, [{ tags: ['corpus'] }, { tags: [] }])).toEqual([]);
  });

  test('getApiTagScope normalizes the env value', () => {
    process.env[API_TAG_SCOPE_ENV] = ' Corpus/ ';
    expect(getApiTagScope()).toBe('corpus');
  });

  test('filterNotesForCtx: cookie sees all, key sees the scope', () => {
    process.env[API_TAG_SCOPE_ENV] = 'corpus';
    const notes = [{ tags: ['corpus/x'] }, { tags: ['privat'] }];
    expect(filterNotesForCtx(COOKIE, notes)).toEqual(notes);
    expect(filterNotesForCtx(KEY, notes)).toEqual([{ tags: ['corpus/x'] }]);
  });

  describe('scopeNoteInput', () => {
    test('normalizes, dedupes, drops invalid tags and falls back to the scope tag', () => {
      process.env[API_TAG_SCOPE_ENV] = 'corpus';
      expect(scopeNoteInput(KEY, { tags: ['Corpus/Projekt'] }, { isCreate: true }).tags).toEqual(['corpus/projekt']);
      expect(scopeNoteInput(KEY, { tags: ['Corpus', 'corpus', '  '] }, { isCreate: true }).tags).toEqual(['corpus']);
      expect(scopeNoteInput(KEY, body({}), { isCreate: true }).tags).toEqual(['corpus']);
    });

    test('every new tag is placed under the scope', () => {
      process.env[API_TAG_SCOPE_ENV] = 'corpus';
      const place = (tags: string[]) => scopeNoteInput(KEY, { tags }, { isCreate: true }).tags;
      expect(place(['privat'])).toEqual(['corpus/privat']);
      expect(place(['Privat/Gesundheit'])).toEqual(['corpus/privat/gesundheit']);
      expect(place(['corpus/x', 'corpus'])).toEqual(['corpus/x', 'corpus']);
      expect(place(['privat', 'corpus/privat'])).toEqual(['corpus/privat']);
    });

    test('a key PUT keeps the tags the note already carries and places only new ones', () => {
      process.env[API_TAG_SCOPE_ENV] = 'corpus';
      const put = (note: string[], tags: string[]) =>
        scopeNoteInput({ ...KEY, note: { tags: note } }, { tags }, { isCreate: false }).tags;
      expect(put(['Privat', 'corpus/x'], ['privat', 'corpus/x', 'neu'])).toEqual(['Privat', 'corpus/x', 'corpus/neu']);
      // Dropping the scope tag would lose the note: the scope tag comes back.
      expect(put(['privat', 'corpus/x'], ['privat'])).toEqual(['privat', 'corpus']);
      // A case variant of an existing tag is the same tag, not a second one.
      expect(put(['Corpus/Privat', 'corpus/x'], ['Corpus/Privat', 'privat', 'corpus/x'])).toEqual(['Corpus/Privat', 'corpus/x']);
    });

    test('a key PUT without tags leaves the body alone', () => {
      process.env[API_TAG_SCOPE_ENV] = 'corpus';
      expect(scopeNoteInput(KEY, body({ title: 't' }), { isCreate: false })).toEqual({ title: 't' });
    });

    test('a key POST with an id is rejected (idempotent replay could leak a foreign note)', () => {
      process.env[API_TAG_SCOPE_ENV] = 'corpus';
      expect(() => scopeNoteInput(KEY, { id: 'x' }, { isCreate: true })).toThrow(ScopeInputError);
    });

    test('cookie bodies pass through untouched', () => {
      expect(scopeNoteInput(COOKIE, { tags: ['Privat'], id: 'x' }, { isCreate: true })).toEqual({
        tags: ['Privat'],
        id: 'x',
      });
    });
  });
});
