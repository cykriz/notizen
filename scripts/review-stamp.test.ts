import { describe, expect, test } from 'bun:test';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import path from 'path';

import { parseReviewStatus } from './reviewTree';

const script = path.join(import.meta.dir, 'review-stamp.ts');

describe('parseReviewStatus', () => {
  test('reads the last status line, and nothing else', () => {
    expect(parseReviewStatus('done\nREVIEW: clean')).toEqual({ kind: 'clean' });
    expect(parseReviewStatus('REVIEW: open 2\nREVIEW: fixed\n')).toEqual({ kind: 'fixed' });
    expect(parseReviewStatus('REVIEW: open 3')).toEqual({ kind: 'open', count: 3 });
    expect(parseReviewStatus('The REVIEW: clean line is missing')).toBeNull();
    expect(parseReviewStatus('')).toBeNull();
  });
});

describe('commit review handshake', () => {
  function repo() {
    const dir = mkdtempSync(path.join(tmpdir(), 'review-stamp-test-'));
    const env = { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't',
      GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't' };
    const run = (cmd: string[], stdin?: string) => {
      const result = Bun.spawnSync(cmd, { cwd: dir, env, stdin: stdin === undefined ? 'ignore' : Buffer.from(stdin),
        stderr: 'pipe' });
      return { code: result.exitCode, out: result.stdout.toString() };
    };
    const spawn = (args: string[]) => Bun.spawn(['bun', script, ...args], { cwd: dir, env, stdin: 'pipe',
      stdout: 'pipe', stderr: 'pipe' });
    const file = (name: string, text: string) => {
      writeFileSync(path.join(dir, name), text);
    };
    file('a.ts', 'one\n');
    expect(run(['git', 'init', '-q']).code).toBe(0);
    expect(run(['git', 'add', '.']).code).toBe(0);
    expect(run(['git', '-c', 'commit.gpgsign=false', 'commit', '-qm', 'base']).code).toBe(0);
    return { dir, run, spawn, file };
  }

  // One full cycle: gate wakes the listener, the session "reviews" and fixes, finalize answers the gate.
  async function cycle(r: ReturnType<typeof repo>, reply: string, fix?: () => void, early?: string) {
    const listener = r.spawn(['listen']);
    void listener.stdin.write('{}');
    void listener.stdin.end();
    while (!existsSync(path.join(r.dir, '.git', 'review-listener'))) {
      await Bun.sleep(50); // the listener registers its pid
    }
    const gate = r.spawn(['gate']);
    expect(await listener.exited).toBe(2);
    const wake = await new Response(listener.stderr).text();
    fix?.();
    if (early !== undefined) {
      // A turn that ends before the background review answered leaves the review pending.
      expect(r.run(['bun', script, 'finalize'], JSON.stringify({ last_assistant_message: early })).code).toBe(0);
    }

    expect(r.run(['bun', script, 'finalize'], JSON.stringify({ last_assistant_message: reply })).code).toBe(0);
    return { gateCode: await gate.exited, wake };
  }

  test('reviews unreviewed changes once, leaves fixes unstaged, then passes without a second review', async () => {
    const r = repo();
    try {
      r.file('a.ts', 'two\n');
      expect(r.run(['git', 'add', 'a.ts']).code).toBe(0);
      const { gateCode, wake } = await cycle(r, 'Fixed.\nREVIEW: fixed', () => {
        r.file('a.ts', 'two, fixed\n');
      });
      expect(wake).toContain('Review the changes from tree');
      expect(wake).toContain('-- a.ts');
      expect(gateCode).toBe(0);
      expect(r.run(['git', 'diff', '--name-only']).out).toBe('a.ts\n'); // the fix stays unstaged, out of the commit
      expect(r.run(['git', 'diff', '--cached', '--name-only']).out).toBe('a.ts\n'); // the commit keeps what was staged
      expect(r.run(['bun', script, 'gate']).code).toBe(0); // reviewed: no second review
    } finally {
      rmSync(r.dir, { recursive: true });
    }
  }, 20_000);

  test('waits through turns without a status line; open findings block once, then pass', async () => {
    const r = repo();
    try {
      r.file('b.ts', 'new\n'); // untracked counts as a change too
      const { gateCode } = await cycle(r, 'Needs a decision.\nREVIEW: open 1', undefined, 'Review running.');
      expect(gateCode).toBe(1);
      expect(r.run(['bun', script, 'gate']).code).toBe(0); // reviewed once: the retry needs no second review
    } finally {
      rmSync(r.dir, { recursive: true });
    }
  }, 20_000);
});

describe('post-implementation review', () => {
  test('runs once after the first change, not for tweaks, again after a commit', () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'review-first-test-'));
    const env = { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't',
      GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't' };
    const run = (cmd: string[], stdin?: string) => {
      const result = Bun.spawnSync(cmd, { cwd: dir, env, stdin: stdin === undefined ? 'ignore' : Buffer.from(stdin),
        stderr: 'pipe' });
      return { code: result.exitCode, err: result.stderr.toString() };
    };
    const stop = (message = '') => run(['bun', script, 'finalize'], JSON.stringify({ last_assistant_message: message }));
    const file = (text: string) => {
      writeFileSync(path.join(dir, 'a.ts'), text);
    };
    try {
      file('one\n');
      run(['git', 'init', '-q']);
      run(['git', 'add', '.']);
      run(['git', '-c', 'commit.gpgsign=false', 'commit', '-qm', 'base']);

      expect(stop().code).toBe(0); // nothing changed: no review
      file('two\n');
      const first = stop();
      expect(first.code).toBe(2); // first implementation: review now
      expect(first.err).toContain('Review the changes from tree');
      expect(stop().code).toBe(0); // the woken turn is still running: no second request
      expect(stop('Done.\nREVIEW: clean').code).toBe(0);

      file('three\n');
      expect(stop().code).toBe(0); // a tweak after the review waits for the commit review

      run(['git', 'add', '.']);
      run(['git', '-c', 'commit.gpgsign=false', 'commit', '-qm', 'next']);
      file('four\n');
      expect(stop().code).toBe(2); // new HEAD: the next implementation is reviewed again
    } finally {
      rmSync(dir, { recursive: true });
    }
  }, 20_000);
});
