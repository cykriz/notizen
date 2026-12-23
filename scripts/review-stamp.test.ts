import { describe, expect, test } from 'bun:test';
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs';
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
      GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't', REVIEW_POLL_MS: '50' };
    const run = (cmd: string[], stdin?: string) => {
      const result = Bun.spawnSync(cmd, { cwd: dir, env, stdin: stdin === undefined ? 'ignore' : Buffer.from(stdin),
        stderr: 'pipe' });
      return { code: result.exitCode, out: result.stdout.toString(), err: result.stderr.toString() };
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
    const start = (cmd: string[]) => Bun.spawn(cmd, { cwd: dir, env, stdout: 'pipe', stderr: 'pipe' });
    /** From here on `git commit` runs the gate as its real pre-commit hook. */
    const installHook = () => {
      const hook = path.join(dir, '.git', 'hooks', 'pre-commit');
      writeFileSync(hook, `#!/bin/sh\nexec bun "${script}" gate\n`);
      chmodSync(hook, 0o755);
    };
    return { dir, run, spawn, start, file, installHook };
  }

  // One full cycle: gate wakes the listener, the session "reviews" and fixes, finalize answers the gate.
  async function cycle(r: ReturnType<typeof repo>, reply: string, fix?: () => void, early?: string, commit?: string[]) {
    const listener = r.spawn(['listen']);
    void listener.stdin.write('{}');
    void listener.stdin.end();
    while (!existsSync(path.join(r.dir, '.git', 'review-listener'))) {
      await Bun.sleep(50); // the listener registers its pid
    }
    const gate = commit === undefined ? r.spawn(['gate']) : r.start(commit);
    expect(await listener.exited).toBe(2);
    const wake = await new Response(listener.stderr).text();
    fix?.();
    if (early !== undefined) {
      // A turn that ends before the background review answered leaves the review pending.
      expect(r.run(['bun', script, 'finalize'], JSON.stringify({ last_assistant_message: early })).code).toBe(0);
    }

    expect(r.run(['bun', script, 'finalize'], JSON.stringify({ last_assistant_message: reply })).code).toBe(0);
    return { gateCode: await gate.exited, gateErr: await new Response(gate.stderr).text(), wake };
  }

  test('reviews unreviewed changes once, stages the fixes, then passes without a second review', async () => {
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
      expect(r.run(['git', 'diff', '--name-only']).out).toBe('');
      expect(r.run(['git', 'show', ':a.ts']).out).toBe('two, fixed\n');
      expect(r.run(['bun', script, 'gate']).code).toBe(0); // reviewed: no second review
    } finally {
      rmSync(r.dir, { recursive: true });
    }
  }, 20_000);

  const TEN = Array.from({ length: 10 }, (_, i) => `line ${String(i)}\n`);
  const withLines = (changes: Record<number, string>) => TEN.map((line, i) => changes[i] ?? line).join('');
  const commit = (...args: string[]) => ['git', '-c', 'commit.gpgsign=false', 'commit', '-qm', 'work', ...args];

  /** A repo with a ten-line `a.ts` and `later.ts` committed, and the gate as its pre-commit hook. */
  function hookedRepo() {
    const r = repo();
    r.file('a.ts', withLines({}));
    r.file('later.ts', 'one\n');
    r.run(['git', 'add', '.']);
    expect(r.run(commit()).code).toBe(0);
    r.installHook();
    return r;
  }

  test('the waiting commit gets the fixes, but nothing else that was left unstaged', async () => {
    const r = hookedRepo();
    try {
      r.file('a.ts', withLines({ 0: 'staged\n' }));
      r.run(['git', 'add', 'a.ts']);
      r.file('a.ts', withLines({ 0: 'staged\n', 9: 'unstaged\n' }));
      r.file('later.ts', 'two\n');
      const { gateCode, gateErr } = await cycle(r, 'REVIEW: fixed', () => {
        r.file('a.ts', withLines({ 0: 'fixed\n', 9: 'unstaged\n' }));
        r.file('later.ts', 'two, fixed\n');
      }, undefined, commit());
      expect(gateCode).toBe(0);
      expect(r.run(['git', 'show', 'HEAD:a.ts']).out).toBe(withLines({ 0: 'fixed\n' }));
      expect(gateErr).toContain('not staged: later.ts');
      expect(r.run(['git', 'show', 'HEAD:later.ts']).out).toBe('one\n');
      expect(r.run(['git', 'diff', '--name-only']).out).toBe('a.ts\nlater.ts\n');
      expect(readFileSync(path.join(r.dir, 'a.ts'), 'utf8')).toBe(withLines({ 0: 'fixed\n', 9: 'unstaged\n' }));
    } finally {
      rmSync(r.dir, { recursive: true });
    }
  }, 20_000);

  test('`git commit -a` gets the fixes too', async () => {
    const r = hookedRepo();
    try {
      r.file('a.ts', withLines({ 0: 'two\n' }));
      const { gateCode } = await cycle(r, 'REVIEW: fixed', () => {
        r.file('a.ts', withLines({ 0: 'fixed\n' }));
      }, undefined, commit('-a'));
      expect(gateCode).toBe(0);
      expect(r.run(['git', 'show', 'HEAD:a.ts']).out).toBe(withLines({ 0: 'fixed\n' }));
      expect(r.run(['git', 'status', '--porcelain']).out).toBe('');
    } finally {
      rmSync(r.dir, { recursive: true });
    }
  }, 20_000);

  test('blocks and names a file outside the reviewed changes, and a moved one', async () => {
    const r = hookedRepo();
    try {
      r.file('a.ts', withLines({ 0: 'staged\n' }));
      r.run(['git', 'add', 'a.ts']);
      const { gateCode, gateErr } = await cycle(r, 'REVIEW: fixed', () => {
        rmSync(path.join(r.dir, 'a.ts'));
        r.file('bücher.ts', withLines({ 0: 'staged\n' }));
      }, undefined, commit());
      expect(gateCode).toBe(1);
      expect(gateErr).toContain('not part of this commit: bücher.ts');
      expect(r.run(['git', 'show', ':a.ts']).out).toBe(withLines({ 0: 'staged\n' }));
    } finally {
      rmSync(r.dir, { recursive: true });
    }
  }, 20_000);

  test('a fix that deletes a committed file deletes it in the commit', async () => {
    const r = hookedRepo();
    try {
      r.file('a.ts', withLines({ 0: 'staged\n' }));
      r.run(['git', 'add', 'a.ts']);
      const { gateCode } = await cycle(r, 'REVIEW: fixed', () => {
        rmSync(path.join(r.dir, 'a.ts'));
      }, undefined, commit());
      expect(gateCode).toBe(0);
      expect(r.run(['git', 'ls-tree', '--name-only', 'HEAD']).out).toBe('later.ts\n');
    } finally {
      rmSync(r.dir, { recursive: true });
    }
  }, 20_000);

  test('blocks when the fixes cannot go into the commit: unstaged hunk, or a commit by path', async () => {
    for (const args of [[], ['a.ts']]) {
      const r = hookedRepo();
      try {
        r.file('a.ts', withLines({ 0: 'staged\n' }));
        r.run(['git', 'add', 'a.ts']);
        if (args.length === 0) {
          r.file('a.ts', withLines({ 0: 'staged\n', 9: 'unstaged\n' }));
        }

        const { gateCode } = await cycle(r, 'REVIEW: fixed', () => {
          r.file('a.ts', withLines({ 0: 'staged\n', 9: 'fixed\n' }));
        }, undefined, commit(...args));
        expect(gateCode).toBe(1);
        expect(r.run(['git', 'show', 'HEAD:a.ts']).out).toBe(withLines({}));
        expect(r.run(['git', 'show', ':a.ts']).out).toBe(withLines({ 0: 'staged\n' }));
      } finally {
        rmSync(r.dir, { recursive: true });
      }
    }
  }, 40_000);

  /** The post-implementation review: requested at the end of a turn, answered with `reply` after `fix`. */
  function firstReview(r: ReturnType<typeof repo>, reply: string, fix: () => void) {
    expect(r.run(['bun', script, 'finalize'], '{}').code).toBe(2);
    fix();
    expect(r.run(['bun', script, 'finalize'], JSON.stringify({ last_assistant_message: reply })).code).toBe(0);
  }

  test('fixes made before the commit, but after staging, go in; unstaged hunks stay out', () => {
    const r = hookedRepo();
    try {
      r.file('a.ts', withLines({ 0: 'staged\n' }));
      r.run(['git', 'add', 'a.ts']);
      r.file('a.ts', withLines({ 0: 'staged\n', 9: 'unstaged\n' }));
      r.file('later.ts', 'two\n');
      firstReview(r, 'REVIEW: fixed', () => {
        r.file('a.ts', withLines({ 0: 'fixed\n', 9: 'unstaged\n' }));
        r.file('later.ts', 'two, fixed\n');
      });
      const result = r.run(commit());
      expect(result.code).toBe(0);
      expect(result.err).toContain('not staged: later.ts');
      expect(r.run(['git', 'show', 'HEAD:a.ts']).out).toBe(withLines({ 0: 'fixed\n' }));
      expect(r.run(['git', 'show', 'HEAD:later.ts']).out).toBe('one\n');
    } finally {
      rmSync(r.dir, { recursive: true });
    }
  }, 20_000);

  test('a fix the user staged already, tweaked or not, is left alone', () => {
    for (const rest of [{}, { 9: 'unstaged\n' }] as Record<number, string>[]) {
      const r = hookedRepo();
      try {
        r.file('a.ts', withLines({ 0: 'two\n', ...rest }));
        firstReview(r, 'REVIEW: fixed', () => {
          r.file('a.ts', withLines({ 0: 'fixed\n', ...rest }));
        });
        const staged = withLines({ 0: 'fixed\n' });
        r.file('a.ts', staged);
        r.run(['git', 'add', 'a.ts']);
        r.file('a.ts', withLines({ 0: 'fixed\n', ...rest }));
        expect(r.run(commit()).code).toBe(0);
        expect(r.run(['git', 'show', 'HEAD:a.ts']).out).toBe(staged);
      } finally {
        rmSync(r.dir, { recursive: true });
      }
    }
  }, 20_000);

  test('the retry after open findings brings the fixes; one that does not apply blocks only once', async () => {
    const r = hookedRepo();
    try {
      r.file('a.ts', withLines({ 0: 'staged\n' }));
      r.run(['git', 'add', 'a.ts']);
      const { gateCode } = await cycle(r, 'REVIEW: open 1', () => {
        r.file('a.ts', withLines({ 0: 'fixed\n' }));
      }, undefined, commit());
      expect(gateCode).toBe(1);
      expect(r.run(commit()).code).toBe(0);
      expect(r.run(['git', 'show', 'HEAD:a.ts']).out).toBe(withLines({ 0: 'fixed\n' }));

      r.file('a.ts', withLines({ 0: 'next\n' }));
      r.run(['git', 'add', 'a.ts']);
      r.file('a.ts', withLines({ 0: 'next\n', 9: 'unstaged\n' }));
      firstReview(r, 'REVIEW: fixed', () => {
        r.file('a.ts', withLines({ 0: 'next\n', 9: 'fixed\n' }));
      });
      expect(r.run(commit()).code).toBe(1);
      expect(r.run(commit()).code).toBe(0);
      expect(r.run(['git', 'show', 'HEAD:a.ts']).out).toBe(withLines({ 0: 'next\n' }));
    } finally {
      rmSync(r.dir, { recursive: true });
    }
  }, 20_000);

  test('a blocked file does not cost the other files their fixes', () => {
    const r = hookedRepo();
    try {
      r.file('a.ts', withLines({ 0: 'staged\n' }));
      r.file('later.ts', withLines({ 0: 'staged\n' }));
      r.run(['git', 'add', '.']);
      r.file('later.ts', withLines({ 0: 'staged\n', 9: 'unstaged\n' }));
      firstReview(r, 'REVIEW: fixed', () => {
        r.file('a.ts', withLines({ 0: 'fixed\n' }));
        r.file('later.ts', withLines({ 0: 'staged\n', 9: 'fixed\n' }));
      });
      const blocked = r.run(commit());
      expect(blocked.code).toBe(1);
      expect(blocked.err).toContain('later.ts');
      expect(r.run(['git', 'show', ':a.ts']).out).toBe(withLines({ 0: 'staged\n' }));

      r.run(['git', 'add', 'later.ts']);
      expect(r.run(commit()).code).toBe(0);
      expect(r.run(['git', 'show', 'HEAD:a.ts']).out).toBe(withLines({ 0: 'fixed\n' }));
      expect(r.run(['git', 'show', 'HEAD:later.ts']).out).toBe(withLines({ 0: 'staged\n', 9: 'fixed\n' }));
    } finally {
      rmSync(r.dir, { recursive: true });
    }
  }, 20_000);

  test('a fix that turns one block into a copy of another is not taken for staged', () => {
    const r = hookedRepo();
    try {
      const block = (middle: string) => `1\n2\n3\n${middle}\n5\n6\n7\n`;
      const rest = (last: string) => TEN.join('') + last;
      r.file('a.ts', rest('') + block('bad') + rest('') + block('good') + rest('end\n'));
      r.run(['git', 'add', 'a.ts']);
      r.file('a.ts', rest('') + block('bad') + rest('') + block('good') + rest('unstaged\n'));
      firstReview(r, 'REVIEW: fixed', () => {
        r.file('a.ts', rest('') + block('good') + rest('') + block('good') + rest('unstaged\n'));
      });
      const result = r.run(commit());
      expect(result.code).toBe(1);
      expect(result.err).toContain('a.ts: the fix matches more than one place');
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
