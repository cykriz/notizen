import { describe, expect, test } from 'bun:test';
import { NOTE_FONT_SIZE_INIT_SCRIPT, NOTE_FONT_SIZE_STORAGE_KEY, NOTE_FONT_SIZES } from './noteFontConstants';

// Runs the inline <head> script against stubbed globals and returns the classes it added.
function runInitScript(getItem: (key: string) => string | null): string[] {
  const added: string[] = [];
  const document = { documentElement: { classList: { add: (c: string) => added.push(c) } } };
  const localStorage = { getItem };
  // eslint-disable-next-line no-new-func, @typescript-eslint/no-implied-eval -- the script ships as a string; this runs it as the browser would
  const run = new Function('localStorage', 'document', NOTE_FONT_SIZE_INIT_SCRIPT) as (s: object, d: object) => void;
  run(localStorage, document);
  return added;
}

describe('NOTE_FONT_SIZE_INIT_SCRIPT', () => {
  test('adds the stored step class, read from the store key', () => {
    const keys: string[] = [];
    const added = runInitScript((key) => {
      keys.push(key);
      return 'lg';
    });
    expect(keys).toEqual([NOTE_FONT_SIZE_STORAGE_KEY]);
    expect(added).toEqual([NOTE_FONT_SIZES.lg.className]);
  });

  test.each(['md', null, 'constructor', '__proto__', 'toString', 'huge'])('adds nothing for %p', (value) => {
    expect(runInitScript(() => value)).toEqual([]);
  });

  test('swallows a throwing storage access', () => {
    expect(
      runInitScript(() => {
        throw new Error('SecurityError');
      }),
    ).toEqual([]);
  });
});
