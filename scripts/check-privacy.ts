#!/usr/bin/env bun
/**
 * Personal-data gate — keeps the maintainer's personal data out of a public history.
 *
 * Two modes:
 *   check-privacy.ts               every git-listed file (`bun run lint:privacy`)
 *   check-privacy.ts --range A..B  the added lines and the message of every commit in A..B (pre-push, CI)
 *
 * The range mode exists because a tree scan misses two things a push publishes: commit messages, and
 * content one commit adds and a later commit in the same push removes. `A` all zeros (a new branch) or an
 * object this clone does not have scans `B --not --remotes` — the commits no remote has yet — instead of
 * the whole history.
 *
 * Output is `path:line: kind`, never the value (G2: CI logs are public). Predicate and allowlist matching
 * live in `privacyRules.ts`; the exceptions in `privacyAllowlist.ts`, each with a reason.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';

import { PRIVACY_ALLOWLIST } from './privacyAllowlist';
import { type AllowEntry, type PrivacyHit, isAllowed, scanText } from './privacyRules';

/** Pseudo path of a commit message, so allowlist entries can address messages too. */
const MESSAGE_PATH = 'COMMIT_MSG';
/** The maintainer's identifiers, one per line (`#` = comment) — gitignored, never tracked (checked below). */
const DENYLIST = '.privacy-denylist';

// The repo is the one the caller stands in (hooks run from its root), not the one this file lives in.
function git(...args: string[]): string {
  return execFileSync('git', args, { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
}

/** Whether a git query succeeds; its own error output is the expected "no", so it stays silent. */
function gitOk(...args: string[]): boolean {
  try {
    execFileSync('git', args, { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

/**
 * Reads the denylist from the repo root, or from `PRIVACY_DENYLIST` (another file — tests use synthetic
 * entries). A tracked denylist would publish exactly what it lists, so that fails the check outright.
 */
function loadIdentifiers(): string[] {
  if (gitOk('ls-files', '--error-unmatch', DENYLIST)) {
    throw new Error(`${DENYLIST} is tracked by git — git rm --cached it; it must stay local`);
  }

  const file = process.env.PRIVACY_DENYLIST ?? DENYLIST;
  const raw = existsSync(file) ? readFileSync(file, 'utf8') : '';
  const ids = raw.split('\n').map((id) => id.trim()).filter((id) => id !== '' && !id.startsWith('#'));
  if (ids.length === 0) {
    console.error(`privacy: ${DENYLIST} is missing or empty — generic patterns only.`);
    console.error(`  Create it from ${DENYLIST}.example, one identifier per line.`);
  }

  return ids;
}

class Reporter {
  count = 0;

  constructor(private readonly ids: string[], private readonly allowlist: readonly AllowEntry[]) {}

  /** `label` prefixes the location (a commit); `lineOf` maps a hit line to the line shown. */
  check(file: string, text: string, label = '', lineOf = (line: number) => line): void {
    const hits: PrivacyHit[] = scanText(text, this.ids).filter((hit) => !isAllowed(file, hit, this.allowlist));
    for (const hit of hits) {
      console.error(`${label}${file}:${String(lineOf(hit.line))}: ${hit.kind}`);
    }
    this.count += hits.length;
  }
}

function scanTree(reporter: Reporter): void {
  const files = git('ls-files', '--cached', '--others', '--exclude-standard').split('\n').filter(Boolean);
  for (const file of files) {
    let content: string;
    try {
      content = readFileSync(file, 'utf8');
    } catch {
      continue; // deleted in the worktree, or a directory entry (submodule)
    }
    if (!content.includes('\0')) {
      reporter.check(file, content);
    }
  }
}

function commitsIn(range: string): string[] {
  // `noUncheckedIndexedAccess` is off, so the arity is checked on the array, not on the destructured type.
  const parts = range.split('..');
  if (parts.length !== 2 || parts.some((part) => part === '')) {
    throw new Error(`--range needs A..B, got "${range}"`);
  }

  const [from, to] = parts;

  const known = !/^0+$/.test(from) && gitOk('cat-file', '-e', `${from}^{commit}`);
  const args = known ? [`${from}..${to}`] : [to, '--not', '--remotes'];

  return git('rev-list', '--reverse', ...args).split('\n').filter(Boolean);
}

/** Added lines of one commit, with their line numbers in the new file. */
function scanCommit(reporter: Reporter, sha: string): void {
  const label = `${sha.slice(0, 7)} `;
  reporter.check(MESSAGE_PATH, git('log', '-1', '--format=%B', sha), label);

  const diff = git(
    '-c', 'core.quotePath=false', 'show', '--format=', '--unified=0', '--no-color', '--no-ext-diff',
    '--src-prefix=a/', '--dst-prefix=b/', '--first-parent', sha,
  );
  let file = '';
  let added: { text: string; line: number }[] = [];
  let next = 0;
  const flush = () => {
    if (file !== '' && added.length > 0) {
      const lines = added;
      reporter.check(file, lines.map((a) => a.text).join('\n'), label, (i) => lines[i - 1].line);
    }

    added = [];
  };

  let previous = '';

  for (const line of diff.split('\n')) {
    // A file header only right after its `--- ` line: an added line reading `++ x` also starts with `+++ `.
    const isHeader = line.startsWith('+++ ') && previous.startsWith('--- ');

    previous = line;

    if (isHeader) {
      flush();
      file = line === '+++ /dev/null' ? '' : line.slice('+++ b/'.length);
    } else if (line.startsWith('@@')) {
      next = Number(/\+(\d+)/.exec(line)?.[1] ?? 0);
    } else if (line.startsWith('+') && file !== '') {
      added.push({ text: line.slice(1), line: next });
      next += 1;
    }
  }
  flush();
}

function run(): number {
  const args = process.argv.slice(2);
  const ranged = args[0] === '--range';
  if (args.length > 0 && !(ranged && args.length === 2)) {
    // A typo must not fall through to a green tree scan — from inside a hook that reads as a pass.
    console.error(`usage: check-privacy.ts [--range A..B], got "${args.join(' ')}"`);
    return 2;
  }

  process.chdir(git('rev-parse', '--show-toplevel').trim()); // git paths are relative to the root
  const reporter = new Reporter(loadIdentifiers(), PRIVACY_ALLOWLIST);
  if (ranged) {
    for (const sha of commitsIn(args[1])) {
      scanCommit(reporter, sha);
    }
  } else {
    scanTree(reporter);
  }

  if (reporter.count > 0) {
    console.error(`\n${String(reporter.count)} personal-data hit(s). Make it generic (placeholder, env var,`);
    console.error('*.example), or add a reasoned exception to scripts/privacyAllowlist.ts.');
    return 1;
  }

  return 0;
}

try {
  process.exit(run());
} catch (error) {
  // A git or denylist failure must fail the hook, readably — never read as a clean scan.
  console.error(`check-privacy: ${error instanceof Error ? error.message : String(error)}`);
  process.exit(2);
}
