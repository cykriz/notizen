import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { mkdtempSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import path from 'path';

import { PRIVACY_ALLOWLIST } from './privacyAllowlist';
import { type AllowEntry, type PrivacyHit, isAllowed, scanText } from './privacyRules';

// Every synthetic value is assembled at run time, so this file itself stays clean for `lint:privacy`.
const AT = '@';
const FAKE_MAIL = `jane.roe${AT}corp-mail.test`;
const FAKE_HOME = ['', 'Users', 'janeroe', 'repo'].join('/');
const FAKE_IP = ['192', '168', '4', '20'].join('.');
const FAKE_TOKEN = `ghp_${'a1B2'.repeat(9)}`;
const FAKE_KEY = ['-----BEGIN RSA', 'PRIVATE', 'KEY-----'].join(' ');
const FAKE_ID = 'Quuxbert';

const kinds = (text: string, ids: string[] = []) => scanText(text, ids).map((hit) => hit.kind);

describe('scanText', () => {
  test('finds every generic kind with its line', () => {
    const text = [`mail ${FAKE_MAIL}`, `path ${FAKE_HOME}/x`, `ip ${FAKE_IP}`, FAKE_TOKEN, FAKE_KEY].join('\n');
    expect(scanText(text, []).map((hit) => [hit.line, hit.kind])).toEqual([
      [1, 'email'],
      [2, 'home-path'],
      [3, 'private-ip'],
      [4, 'token'],
      [5, 'private-key'],
    ]);
  });

  test('a version number is no address, and neither are five octets or a public IP', () => {
    expect(kinds('bumped to 10.4.0 and 10.4.3')).toEqual([]);
    expect(kinds(`${FAKE_IP}.7`)).toEqual([]);
    expect(kinds(['8', '8', '8', '8'].join('.'))).toEqual([]);
  });

  test('the documented placeholder form of a home path passes', () => {
    expect(kinds('/Users/<name>/repo and $HOME/repo')).toEqual([]);
  });

  test('package specifiers are no email', () => {
    expect(kinds('npx shadcn@latest add button, import from @types/node')).toEqual([]);
  });

  test('identifiers match case-insensitively and only as whole words', () => {
    expect(kinds(`by ${FAKE_ID.toUpperCase()} today`, [FAKE_ID])).toEqual(['identifier']);
    expect(kinds(`${FAKE_ID}s and pre${FAKE_ID}`, [FAKE_ID])).toEqual([]);
    expect(kinds('regex chars (a+b)', ['(a+b)'])).toEqual(['identifier']);
  });

  test('two hits of one kind on one line are reported separately', () => {
    expect(kinds(`${FAKE_MAIL} ${FAKE_MAIL}`)).toEqual(['email', 'email']);
  });
});

describe('allowlist', () => {
  const hit = (kind: PrivacyHit['kind'], match: string): PrivacyHit => ({ line: 1, kind, match });

  test('matches by kind, path glob and value glob', () => {
    const list: AllowEntry[] = [{ kind: 'home-path', path: '**/*.test.ts', value: '/Users/x/', reason: 'placeholder user in fixtures' }];
    expect(isAllowed('scripts/a.test.ts', hit('home-path', '/Users/x/'), list)).toBe(true);
    expect(isAllowed('scripts/a.ts', hit('home-path', '/Users/x/'), list)).toBe(false);
    expect(isAllowed('scripts/a.test.ts', hit('home-path', `${FAKE_HOME}/`), list)).toBe(false);
    expect(isAllowed('scripts/a.test.ts', hit('email', '/Users/x/'), list)).toBe(false);
  });

  test('a value glob star spans any characters', () => {
    const list: AllowEntry[] = [{ kind: 'email', path: '*', value: '*@users.noreply.github.com', reason: 'anonymised GitHub address' }];
    expect(isAllowed('COMMIT_MSG', hit('email', `1+bot${AT}users.noreply.github.com`), list)).toBe(true);
  });

  test('an identifier entry cannot spell out the value it protects', () => {
    // @ts-expect-error — an identifier is scoped by path only; its value glob must be '*'
    const entry: AllowEntry = { kind: 'identifier', path: 'LICENSE', value: FAKE_ID, reason: 'the copyright holder' };
    expect(entry.kind).toBe('identifier');
  });

  test('every checked-in exception carries a real reason', () => {
    expect(PRIVACY_ALLOWLIST.length).toBeGreaterThan(0);
    for (const entry of PRIVACY_ALLOWLIST) {
      expect(entry.reason.trim().length).toBeGreaterThanOrEqual(10);
    }
  });
});

describe('check-privacy CLI (throwaway repo)', () => {
  const CHECKER = path.join(import.meta.dir, 'check-privacy.ts');
  let repo = '';
  let base = '';

  const git = (...args: string[]) => {
    const result = Bun.spawnSync(['git', '-c', 'core.hooksPath=/dev/null', '-c', 'commit.gpgsign=false', ...args], {
      cwd: repo,
      env: { ...process.env, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't' },
    });
    expect(result.exitCode).toBe(0);
    return result.stdout.toString().trim();
  };
  const check = (args: string[], ids = '') => {
    // A synthetic denylist outside the fixture repo: the maintainer's real one must never be read here.
    const denylist = path.join(repo, '..', `${path.basename(repo)}.denylist`);
    writeFileSync(denylist, ids);
    const result = Bun.spawnSync(['bun', CHECKER, ...args], {
      cwd: repo,
      env: { ...process.env, PRIVACY_DENYLIST: denylist },
      stderr: 'pipe',
    });
    return { code: result.exitCode, err: result.stderr.toString() };
  };

  beforeAll(() => {
    repo = mkdtempSync(path.join(tmpdir(), 'check-privacy-'));
    git('init', '-q');
    writeFileSync(path.join(repo, 'a.md'), 'clean\n');
    git('add', '.');
    git('commit', '-qm', 'base');
    base = git('rev-parse', 'HEAD');
    // `++ notes` shows up as `+++ notes` in the diff — it must not pass for a file header.
    writeFileSync(path.join(repo, 'a.md'), `clean\n++ notes\ncontact ${FAKE_MAIL}\n`);
    git('commit', '-qam', `add contact for ${FAKE_ID}`);
    writeFileSync(path.join(repo, 'a.md'), 'clean\n');
    git('commit', '-qam', 'remove contact');
  });

  afterAll(() => {
    rmSync(repo, { recursive: true, force: true });
    rmSync(`${repo}.denylist`, { force: true });
  });

  test('the tree is clean once a later commit removed the value', () => {
    expect(check([]).code).toBe(0);
  });

  test('the range still catches it, with its line, and never prints the value', () => {
    const { code, err } = check(['--range', `${base}..HEAD`]);
    expect(code).toBe(1);
    expect(err).toMatch(/[0-9a-f]{7} a\.md:3: email/);
    expect(err).not.toContain(FAKE_MAIL);
  });

  test('a configured identifier in a commit message is caught, without echoing it', () => {
    const { code, err } = check(['--range', `${base}..HEAD`], FAKE_ID);
    expect(code).toBe(1);
    expect(err).toContain('COMMIT_MSG:1: identifier');
    expect(err).not.toContain(FAKE_ID);
  });

  test('an all-zero base scans the commits no remote has', () => {
    expect(check(['--range', `${'0'.repeat(40)}..HEAD`]).code).toBe(1);
  });

  test('a missing identifier store warns and goes on', () => {
    expect(check([]).err).toContain('missing or empty');
  });

  test('a tracked denylist fails the check instead of publishing it', () => {
    writeFileSync(path.join(repo, '.privacy-denylist'), '# none\n');
    git('add', '.privacy-denylist');
    expect(check([]).code).toBe(2);
    git('rm', '-q', '--cached', '.privacy-denylist');
  });

  test('a malformed call fails instead of scanning green', () => {
    expect(check(['--rnage', 'x']).code).toBe(2);
  });
});
