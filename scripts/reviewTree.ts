/**
 * Git state behind the commit review (CLAUDE.md § "Code Review (automatic)"): the working-tree hash,
 * the review stamp, and the files the pre-commit hook and the Claude session talk through.
 */
import { copyFileSync, existsSync, mkdtempSync, readFileSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import path from 'path';

export function git(args: string[], env: Record<string, string> = {}): string {
  const result = Bun.spawnSync(['git', ...args], { env: { ...process.env, ...env }, stderr: 'pipe' });
  if (result.exitCode !== 0) {
    throw new Error(`git ${args.join(' ')}: ${result.stderr.toString()}`);
  }

  return result.stdout.toString().trim();
}

/** Absolute path of a file inside .git (the hook and the session agree on these names). */
export const gitPath = (name: string) => git(['rev-parse', '--path-format=absolute', '--git-path', name]);

export const FILES = {
  listener: 'review-listener', // pid of the session's waiting listener
  now: 'review-now', // pre-commit → listener: review the working tree now
  pending: 'review-pending', // listener → finalize: the review this turn has to finish
  result: 'review-result', // finalize → pre-commit: pass or block
  firstDone: 'review-first-done', // finalize: HEAD at which the post-implementation review ran
  fixes: 'review-fixes', // finalize → pre-commit: fixes no commit has picked up yet
} as const;

/**
 * Tree hash of the working tree, untracked files included, ignored ones not. Built in a throwaway
 * index, so the real index — the user's staging — is never touched. `write-tree` stores the tree as
 * an object, so it can later serve as the base of a diff.
 */
export function treeHash(): string {
  const dir = mkdtempSync(path.join(tmpdir(), 'review-tree-'));
  const index = path.join(dir, 'index');
  try {
    // Seeding from the real index only reuses its stat cache; `add -A` then makes it match the tree.
    const realIndex = gitPath('index');
    if (existsSync(realIndex)) {
      copyFileSync(realIndex, index);
    }

    git(['add', '-A'], { GIT_INDEX_FILE: index });
    return git(['write-tree'], { GIT_INDEX_FILE: index });
  } finally {
    rmSync(dir, { recursive: true });
  }
}

/** The stamp is a ref, so `git gc` never prunes the reviewed tree it points at. */
const STAMP_REF = 'refs/review/stamp';

export function readStamp(): string | null {
  try {
    return git(['rev-parse', '-q', '--verify', `${STAMP_REF}^{tree}`]);
  } catch {
    return null;
  }
}

export const writeStamp = (tree: string) => git(['update-ref', STAMP_REF, tree]);

/** Paths that differ between two trees; a moved file counts as both its old and its new path. */
export const changedPaths = (from: string, to: string) =>
  git(['diff', '--name-only', '--no-renames', '-z', from, to]).split('\0').filter(Boolean);

/** Status line the woken session ends its review turn with (CLAUDE.md § "Code Review (automatic)"). */
export type ReviewStatus = { kind: 'clean' | 'fixed' } | { kind: 'open'; count: number };

export function parseReviewStatus(message: string): ReviewStatus | null {
  const matches = [...message.matchAll(/^REVIEW: (clean|fixed|open (\d+))\s*$/gm)];
  const last = matches.at(-1);
  if (last === undefined) {
    return null;
  }

  const [, word, count] = last;
  if (word.startsWith('open')) {
    return { kind: 'open', count: Number(count) };
  }

  return { kind: word === 'clean' ? 'clean' : 'fixed' };
}

export function listenerAlive(): boolean {
  const file = gitPath(FILES.listener);
  if (!existsSync(file)) {
    return false;
  }

  try {
    process.kill(Number(readFileSync(file, 'utf8')), 0);
    return true;
  } catch {
    return false;
  }
}

/** Paths changed since the last review, minus those a pull or checkout brought in. */
export function unreviewedPaths(base: string, tree: string): string[] {
  const own = new Set(changedPaths(git(['rev-parse', 'HEAD^{tree}']), tree));
  return changedPaths(base, tree).filter((p) => own.has(p));
}

export const headCommit = (): string | null => {
  try {
    return git(['rev-parse', 'HEAD']);
  } catch {
    return null; // no commit yet
  }
};

export function wakeMessage(base: string, tree: string, paths: string[], reason: string): string {
  return [
    `${reason} (CLAUDE.md § "Code Review (automatic)").`,
    `1. Agent \`review-changes\`, prompt exactly: Review the changes from tree ${base} to tree ${tree}: \`git diff ${base} ${tree} -- ${paths.join(' ')}\``,
    '2. Triage every finding against the code and this chat\'s decisions; fix the confirmed ones in the working tree. Do not stage or commit.',
    '3. End the reply with exactly one line: `REVIEW: clean`, `REVIEW: fixed`, or `REVIEW: open <n>` (findings only the user can decide).',
  ].join('\n');
}
