import { afterEach, describe, expect, test } from 'bun:test';

import { API_TAG_SCOPE_ENV, AUTH_VIA } from './apiKeyConstants';
import { ScopeInputError, filterNotesForCtx, getApiTagScope, isNoteInScope, scopeNoteInput } from './apiScope';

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
    test('normalizes, dedupes, drops invalid tags and adds the scope tag only when needed', () => {
      process.env[API_TAG_SCOPE_ENV] = 'corpus';
      expect(scopeNoteInput(KEY, { tags: ['Corpus/Projekt'] }, { isCreate: true }).tags).toEqual(['corpus/projekt']);
      expect(scopeNoteInput(KEY, { tags: ['Corpus', 'corpus', '  '] }, { isCreate: true }).tags).toEqual(['corpus']);
      expect(scopeNoteInput(KEY, { tags: ['privat'] }, { isCreate: false }).tags).toEqual(['privat', 'corpus']);
      expect(scopeNoteInput(KEY, body({}), { isCreate: true }).tags).toEqual(['corpus']);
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
