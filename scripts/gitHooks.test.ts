import { describe, expect, test } from 'bun:test';
import { accessSync, constants, mkdtempSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import path from 'path';

import pkg from '../package.json';

// Git runs hooks straight from the versioned scripts/hooks/ — there is no copy in .git/hooks to go stale.
// That only holds while core.hooksPath points there; `bun install` sets it (package.json `prepare`).
// A clone that skipped it (--ignore-scripts, config unset) commits unchecked without noticing, so
// this test makes that state loud. The expected path is read from `prepare`, not restated here.
const FIX = 'Run `bun install` (its prepare script sets core.hooksPath).';

function git(...args: string[]): string | null {
  const result = Bun.spawnSync(['git', ...args], { cwd: import.meta.dir });
  return result.exitCode === 0 ? result.stdout.toString().trim() : null;
}

const toplevel = git('rev-parse', '--show-toplevel');
const expected = /core\.hooksPath (\S+)/.exec(pkg.scripts.prepare)?.[1];

describe.skipIf(toplevel === null)('git hooks', () => {
  const root = toplevel ?? '';
  const hooksDir = path.join(root, expected ?? '');

  test('core.hooksPath points at the versioned hooks', () => {
    expect(expected).toBeDefined();
    expect(git('config', '--get', 'core.hooksPath'), FIX).toBe(expected ?? '');
  });

  // commit-msg needs no such check: the test below executes it, which fails just as loudly.
  test('pre-commit exists and is executable', () => {
    expect(() => {
      accessSync(path.join(hooksDir, 'pre-commit'), constants.X_OK);
    }).not.toThrow();
  });

  test('commit-msg rejects a German message', () => {
    // Wiring only (hook → $1 → checker); the classification itself lives in languageRules.test.ts.
    const dir = mkdtempSync(path.join(tmpdir(), 'commit-msg-'));
    try {
      const file = path.join(dir, 'COMMIT_EDITMSG');
      writeFileSync(file, 'fix: Notiz wird jetzt korrekt gespeichert\n');
      const result = Bun.spawnSync([path.join(hooksDir, 'commit-msg'), file], { cwd: root, stderr: 'pipe' });
      expect(result.exitCode).not.toBe(0);
    } finally {
      rmSync(dir, { recursive: true });
    }
  });
});
