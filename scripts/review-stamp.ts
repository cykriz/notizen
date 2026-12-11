/**
 * Commit review, driven by the commit itself (CLAUDE.md § "Code Review (automatic)"):
 *
 *   review-stamp.ts listen    async `Stop` hook (asyncRewake): waits for `review-now`, then wakes the
 *                             idle session with the review instruction (exit 2)
 *   review-stamp.ts finalize  `Stop` hook: after the woken turn, stamps the tree and answers pre-commit
 *   review-stamp.ts gate      pre-commit: pass when the working tree is stamped, else request the review
 *                             from the session and wait. Exit 0 pass, 10 pass with staged fixes, 1 block
 */
import { existsSync, readFileSync, renameSync, rmSync, writeFileSync } from 'fs';

import {
  FILES, changedPaths, git, gitPath, listenerAlive, parseReviewStatus, readStamp, treeHash, unstagedPaths,
  untrackedPaths, writeStamp,
} from './reviewTree';

interface HookInput { agent_id?: string; last_assistant_message?: string }
interface Result { pass: boolean; message: string }

const POLL_MS = 2000;
const GATE_WAIT_MS = 15 * 60 * 1000;

// Written aside and renamed into place, so a polling reader never sees a half-written file.
const write = (name: string, value: string) => {
  const target = gitPath(name);
  writeFileSync(`${target}.tmp`, value);
  renameSync(`${target}.tmp`, target);
};
const remove = (name: string) => {
  rmSync(gitPath(name), { force: true });
};
const answer = (result: Result) => {
  write(FILES.result, JSON.stringify(result));
};

/** Paths changed since the last review, minus those a pull or checkout brought in. */
function unreviewedPaths(base: string, tree: string): string[] {
  const own = new Set(changedPaths(git(['rev-parse', 'HEAD^{tree}']), tree));
  return changedPaths(base, tree).filter((p) => own.has(p));
}

function wakeMessage(base: string, tree: string, paths: string[]): string {
  return [
    'Commit review: the user\'s `git commit` is waiting for it (CLAUDE.md § "Code Review (automatic)").',
    `1. Agent \`review-changes\`, prompt exactly: Review the changes from tree ${base} to tree ${tree}: \`git diff ${base} ${tree} -- ${paths.join(' ')}\``,
    '2. Triage every finding against the code and this chat\'s decisions; fix the confirmed ones in the working tree. Do not stage or commit.',
    '3. End the reply with exactly one line: `REVIEW: clean`, `REVIEW: fixed`, or `REVIEW: open <n>` (findings only the user can decide).',
  ].join('\n');
}

async function listen(): Promise<number> {
  const pidFile = gitPath(FILES.listener);
  if (existsSync(pidFile)) {
    try {
      process.kill(Number(readFileSync(pidFile, 'utf8')), 'SIGTERM');
    } catch {
      // Already gone.
    }
  }

  writeFileSync(pidFile, String(process.pid));
  for (;;) {
    if (!existsSync(pidFile) || readFileSync(pidFile, 'utf8') !== String(process.pid)) {
      return 0; // a newer turn's listener took over
    }

    if (existsSync(gitPath(FILES.now))) {
      remove(FILES.now);
      const tree = treeHash();
      const base = readStamp() ?? git(['rev-parse', 'HEAD^{tree}']);
      const paths = unreviewedPaths(base, tree);
      if (paths.length > 0) {
        write(FILES.pending, tree);
        console.error(wakeMessage(base, tree, paths));
        return 2;
      }

      answer({ pass: true, message: 'Nothing unreviewed.' });
    }

    await Bun.sleep(POLL_MS);
  }
}

function finalize(input: HookInput): void {
  if (!existsSync(gitPath(FILES.pending))) {
    return;
  }

  const status = parseReviewStatus(input.last_assistant_message ?? '');
  if (status === null) {
    // Not finished yet: the subagent may still run in the background and the review go on in a later
    // turn. The gate's own deadline is what fails a review that never ends.
    return;
  }

  remove(FILES.pending);

  // Fixes made in this turn are stamped with it: they never trigger another review.
  writeStamp(treeHash());
  answer(status.kind === 'open'
    ? { pass: false, message: `${String(status.count)} finding(s) need your decision — see Claude Code, then commit again.` }
    : { pass: true, message: `Review ${status.kind}.` });
}

function gate(): number {
  if (readStamp() === treeHash()) {
    return 0;
  }

  remove(FILES.result); // before the request, so a quick answer cannot be deleted
  write(FILES.now, '');
  if (!listenerAlive()) {
    console.error('No Claude Code session is waiting in this repo. Open one: it reviews when its next turn ends. Then commit again.');
    return 1;
  }

  const before = new Set([...unstagedPaths(), ...untrackedPaths()]);
  console.warn('Review running in the open Claude Code session …');
  const deadline = Date.now() + GATE_WAIT_MS;
  while (!existsSync(gitPath(FILES.result))) {
    if (Date.now() > deadline) {
      remove(FILES.pending); // a late answer must not pass a later commit
      console.error('The review did not answer within 15 minutes — commit again.');
      return 1;
    }

    Bun.sleepSync(POLL_MS);
  }

  const result = JSON.parse(readFileSync(gitPath(FILES.result), 'utf8')) as Result;
  remove(FILES.result);
  console.warn(result.message);
  if (!result.pass) {
    return 1;
  }

  // Review fixes in files the user had fully staged join this commit; partly staged files stay his.
  // New files a fix created (e.g. a split-out module) join it too.
  const fixed = [...unstagedPaths(), ...untrackedPaths()].filter((p) => !before.has(p));
  if (fixed.length === 0) {
    return 0;
  }

  git(['add', '--', ...fixed]);
  console.warn(`Staged review fixes: ${fixed.join(', ')}`);
  return 10;
}

const [command] = process.argv.slice(2) as [string?];
if (command === 'gate') {
  process.exit(gate());
} else if (command === 'listen' || command === 'finalize') {
  const input = JSON.parse(await Bun.stdin.text()) as HookInput;
  if (input.agent_id !== undefined) {
    process.exit(0); // a subagent's stop, not the session's
  }

  if (command === 'finalize') {
    finalize(input);
    process.exit(0);
  }

  process.exit(await listen());
} else {
  console.error('usage: review-stamp.ts listen | finalize | gate');
  process.exit(2);
}
