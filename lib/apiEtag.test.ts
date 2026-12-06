import { describe, expect, test } from 'bun:test';

import { etagFor, matchesIfNoneMatch, withEtag } from './apiEtag';
import { API_VERSION } from './apiKeyConstants';

const bytes = (text: string) => new TextEncoder().encode(text).buffer;

describe('etagFor', () => {
  test('carries the API version and depends on the bytes', () => {
    expect(etagFor(bytes('a'))).toMatch(new RegExp(`^"v${API_VERSION}-[0-9a-f]{16}"$`));
    expect(etagFor(bytes('a'))).toBe(etagFor(bytes('a')));
    expect(etagFor(bytes('a'))).not.toBe(etagFor(bytes('b')));
  });
});

describe('matchesIfNoneMatch', () => {
  const tag = '"v1-0123456789abcdef"';

  test('exact, weak, in a list, and *', () => {
    expect(matchesIfNoneMatch(tag, tag)).toBe(true);
    expect(matchesIfNoneMatch(`W/${tag}`, tag)).toBe(true);
    expect(matchesIfNoneMatch(`"other", ${tag}`, tag)).toBe(true);
    expect(matchesIfNoneMatch('*', tag)).toBe(true);
  });

  test('no header, another tag, or the tag without quotes do not match', () => {
    expect(matchesIfNoneMatch(undefined, tag)).toBe(false);
    expect(matchesIfNoneMatch('"v1-ffffffffffffffff"', tag)).toBe(false);
    expect(matchesIfNoneMatch('v1-0123456789abcdef', tag)).toBe(false);
  });
});

describe('withEtag', () => {
  // The 200 → 304 sequence itself is tested through attach() in lib/apiRoute.test.ts.
  test('a 200 keeps its body and headers and gains ETag + Cache-Control', async () => {
    const res = await withEtag(new Response('hello', { headers: { 'Content-Type': 'text/plain' } }), undefined);
    expect(await res.text()).toBe('hello');
    expect(res.headers.get('Content-Type')).toBe('text/plain');
    expect(res.headers.get('ETag')).toBe(etagFor(bytes('hello')));
    expect(res.headers.get('Cache-Control')).toBe('private, no-cache');
  });

  test('other statuses pass through untouched', async () => {
    const error = await withEtag(new Response('x', { status: 404 }), '*');
    expect(error.status).toBe(404);
    expect(error.headers.get('ETag')).toBeNull();
  });
});
