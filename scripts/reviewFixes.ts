/**
 * Carries a review's fixes into the commit (CLAUDE.md § "Code Review (automatic)"): `finalize` records
 * what each review changed, the pre-commit gate adds it to files that were staged before the fix.
 */
import { existsSync, readFileSync, rmSync, writeFileSync } from 'fs';
import path from 'path';

import { FILES, changedPaths, git, gitPath, headCommit } from './reviewTree';

/** The tree a review saw, the tree with its fixes, the commit it was made on, and files that blocked before. */
interface Fix { head: string | null; reviewed: string; fixed: string; blocked: string[] }

function readFixes(): Fix[] {
  const file = gitPath(FILES.fixes);
  const head = headCommit();
  const fixes = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) as Fix[] : [];
  // A commit settles its fixes. A branch switch or pull drops them too: then the user stages them by hand.
  return fixes.filter((fix) => fix.head === head);
}

const writeFixes = (fixes: Fix[]) => {
  writeFileSync(gitPath(FILES.fixes), JSON.stringify(fixes));
};

export function recordFix(reviewed: string, fixed: string): void {
  writeFixes([...readFixes(), { head: headCommit(), reviewed, fixed, blocked: [] }]);
}

function apply(patch: Uint8Array, ...args: string[]): { ok: boolean; error: string } {
  const result = Bun.spawnSync(['git', 'apply', '--cached', '--whitespace=nowarn', ...args], { stdin: patch, stderr: 'pipe' });
  return { ok: result.exitCode === 0, error: result.stderr.toString().trim() };
}

/** Adds one file's fix hunks to the index; returns an error, or `null` when they are in. */
function stageFile(file: string, { reviewed, fixed }: Fix): string | null {
  // Not through `git()`: it trims, and a patch needs its last newline. `diff-tree` ignores the user's diff config.
  const patch = Bun.spawnSync(['git', '--literal-pathspecs', 'diff-tree', '-r', '-p', '--binary', reviewed, fixed, '--', file]).stdout;
  const contained = apply(patch, '-R', '--check').ok;
  const applicable = apply(patch, '--check').ok;
  if (contained && !applicable) {
    return null; // staged after the fix, so it is already in
  }

  // `git apply` also matches at an offset: a lookalike block elsewhere makes both directions fit.
  if (contained) {
    return `${file}: the fix matches more than one place.`;
  }

  if (path.basename(process.env.GIT_INDEX_FILE ?? '').startsWith('next-index-')) {
    return `${file}: \`git commit <path>\` uses a temporary index; the real one would undo the fix.`;
  }

  const applied = apply(patch);
  return applied.ok ? null : applied.error;
}

/**
 * Puts every recorded fix into the index of the running commit. Only fix hunks in files the commit contains
 * are added; whatever else is unstaged stays out. All or nothing: an error restores the index and keeps the
 * record, so the retry adds the other fixes. A file blocks only once, after that it counts as left out. `live` = the review ran while this commit waited: a file neither reviewed nor committed may
 * then be a fix or an unrelated edit, which only the user can tell.
 */
export function stageRecordedFixes(live: boolean): { leftOut: string[]; errors: string[] } {
  const fixes = readFixes();
  const before = git(['write-tree']);
  const leftOut = new Set<string>();
  const errors: string[] = [];

  for (const fix of fixes) {
    const inCommit = new Set(changedPaths('HEAD', git(['write-tree'])));
    const inWork = new Set(changedPaths('HEAD', fix.reviewed));
    const unstaged = new Set(git(['diff', '--name-only', '--no-renames', '-z']).split('\0'));

    for (const file of changedPaths(fix.reviewed, fix.fixed)) {
      if (inCommit.has(file)) {
        const error = unstaged.has(file) ? stageFile(file, fix) : null;
        if (error !== null && fix.blocked.includes(file)) {
          leftOut.add(file);
        } else if (error !== null) {
          errors.push(error);
          fix.blocked.push(file);
        }
      } else if (live && !inWork.has(file)) {
        errors.push(`Changed during the review, but not part of this commit: ${file}`);
      } else {
        leftOut.add(file);
      }
    }
  }

  if (errors.length === 0) {
    rmSync(gitPath(FILES.fixes), { force: true });
  } else {
    writeFixes(fixes);
    if (git(['write-tree']) !== before) {
      git(['read-tree', before]);
    }
  }

  return { leftOut: [...leftOut], errors };
}
