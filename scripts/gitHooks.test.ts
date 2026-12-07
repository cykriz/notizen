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

  // commit-msg and pre-push need no such check: the tests below execute them, which fails just as loudly.
  test('pre-commit exists and is executable', () => {
    expect(() => {
      accessSync(path.join(hooksDir, 'pre-commit'), constants.X_OK);
    }).not.toThrow();
  });

  test('pre-push rejects a pushed commit carrying personal data, and skips a branch deletion', () => {
    // Wiring only (stdin ref lines → hook → --range); detection itself lives in privacyRules.test.ts.
    const dir = mkdtempSync(path.join(tmpdir(), 'pre-push-'));
    const env = { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't',
      GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't' };
    const run = (cmd: string[], stdin?: string) =>
      Bun.spawnSync(cmd, { cwd: dir, env, stdin: stdin === undefined ? 'ignore' : Buffer.from(stdin), stderr: 'pipe' });
    try {
      run(['git', 'init', '-q']);
      writeFileSync(path.join(dir, 'a.md'), `${['', 'Users', 'janeroe', 'x'].join('/')  }\n`);
      run(['git', 'add', '.']);
      run(['git', '-c', 'commit.gpgsign=false', 'commit', '-qm', 'probe']);
      const sha = run(['git', 'rev-parse', 'HEAD']).stdout.toString().trim();
      const zero = '0'.repeat(40);
      const hook = path.join(hooksDir, 'pre-push');

      expect(run([hook], `refs/heads/main ${sha} refs/heads/main ${zero}\n`).exitCode).not.toBe(0);
      expect(run([hook], `(delete) ${zero} refs/heads/old ${sha}\n`).exitCode).toBe(0);
    } finally {
      rmSync(dir, { recursive: true });
    }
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
