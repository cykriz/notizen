import { describe, expect, test } from 'bun:test';

import { DOCUMENTS_PATH, NOTES_PATH, TODOS_PATH } from '@/lib/pathConstants';
import { isTabActive, visibleNavTabs, type NavTabHref } from './navTabs';

describe('navTabs', () => {
  test('the documents tab is hidden while paperless is not configured', () => {
    expect(visibleNavTabs(false).map((t) => t.href)).toEqual([NOTES_PATH, TODOS_PATH]);
    expect(visibleNavTabs(true).map((t) => t.href)).toEqual([NOTES_PATH, DOCUMENTS_PATH, TODOS_PATH]);
  });

  test('exactly one tab is active per path', () => {
    const cases: [string, NavTabHref][] = [
      ['/notes', NOTES_PATH],
      ['/notes/abc', NOTES_PATH],
      ['/', NOTES_PATH],
      ['/todos', TODOS_PATH],
      ['/documents', DOCUMENTS_PATH],
      ['/documents/', DOCUMENTS_PATH],
    ];
    for (const [pathname, expected] of cases) {
      const active = visibleNavTabs(true).filter((t) => isTabActive(t.href, pathname)).map((t) => t.href);
      expect({ pathname, active }).toEqual({ pathname, active: [expected] });
    }
  });

  test('a path that only shares a prefix does not activate a tab', () => {
    expect(isTabActive(TODOS_PATH, '/todosx')).toBe(false);
    expect(isTabActive(NOTES_PATH, '/todosx')).toBe(true);
  });
});
