/**
 * Commit review, driven by the commit itself (CLAUDE.md § "Code Review (automatic)"):
 *
 *   review-stamp.ts listen    async `Stop` hook (asyncRewake): waits for `review-now`, then wakes the
 *                             idle session with the review instruction (exit 2)
 *   review-stamp.ts finalize  `Stop` hook: after the woken turn, stamps the tree and answers pre-commit;
 *                             with no review pending, requests the one post-implementation review (exit 2)
 *   review-stamp.ts gate      pre-commit: add the fixes of earlier reviews to the commit; pass when the
 *                             working tree is stamped, else request the review from the session, wait and
 *                             add its fixes, too. Exit 0 pass, 1 block
 */
import { existsSync, readFileSync, renameSync, rmSync, writeFileSync } from 'fs';

import { recordFix, stageRecordedFixes } from './reviewFixes';
import {
  FILES, git, gitPath, headCommit, listenerAlive, parseReviewStatus, readStamp, treeHash, unreviewedPaths,
  wakeMessage, writeStamp,
} from './reviewTree';

interface HookInput { agent_id?: string; last_assistant_message?: string }
interface Result { pass: boolean; message: string }

const POLL_MS = Number(process.env.REVIEW_POLL_MS ?? 2000); // the tests shorten it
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
        console.error(wakeMessage(base, tree, paths, 'Commit review: the user\'s `git commit` is waiting for it'));
        return 2;
      }

      answer({ pass: true, message: 'Nothing unreviewed.' });
    }

    await Bun.sleep(POLL_MS);
  }
}

/**
 * The one review right after the first implementation: once per HEAD, at the end of the first turn that
 * left unreviewed changes. Later tweaks wait for the commit review, which only runs if the tree changed
 * since this stamp. Exit 2 makes the Stop hook hand the message to the session.
 */
function firstReview(): number {
  const head = headCommit();
  const doneFile = gitPath(FILES.firstDone);
  if (existsSync(doneFile) && readFileSync(doneFile, 'utf8') === head) {
    return 0;
  }

  const tree = treeHash();
  const base = readStamp() ?? git(['rev-parse', 'HEAD^{tree}']);
  const paths = unreviewedPaths(base, tree);
  if (paths.length === 0) {
    return 0;
  }

  write(FILES.pending, tree);
  console.error(wakeMessage(base, tree, paths, 'Post-implementation review: run once, right now, unasked'));
  return 2;
}

function finalize(input: HookInput): number {
  if (!existsSync(gitPath(FILES.pending))) {
    return firstReview();
  }

  const status = parseReviewStatus(input.last_assistant_message ?? '');
  if (status === null) {
    // Not finished yet: the subagent may still run in the background and the review go on in a later
    // turn. The gate's own deadline is what fails a review that never ends.
    return 0;
  }

  const reviewed = readFileSync(gitPath(FILES.pending), 'utf8');
  remove(FILES.pending);
  write(FILES.firstDone, headCommit() ?? '');

  // Fixes made in this turn are stamped with it: they never trigger another review.
  const fixed = treeHash();
  writeStamp(fixed);
  // Before the answer: the polling gate reads the record as soon as the result exists.
  if (status.kind !== 'clean' && reviewed !== fixed) {
    recordFix(reviewed, fixed);
  }

  answer(status.kind === 'open'
    ? { pass: false, message: `${String(status.count)} finding(s) need your decision — see Claude Code, then commit again.` }
    : { pass: true, message: `Review ${status.kind}.` });
  return 0;
}

/** The fixes belong to the commit that was reviewed. Returns the exit code: 1 when some do not go in. */
function addFixes(live: boolean): number {
  const { leftOut, errors } = stageRecordedFixes(live);
  if (leftOut.length > 0) {
    console.warn(`Review fixes not in this commit, because they are not staged: ${leftOut.join(', ')}`);
  }

  if (errors.length > 0) {
    console.error([...errors, 'Stage what belongs in, then commit again — the other review fixes are added by themselves.'].join('\n'));
    return 1;
  }

  return 0;
}

function gate(): number {
  // Fixes of an earlier review: made after the user staged, or by one that blocked the last attempt.
  if (addFixes(false) === 1) {
    return 1;
  }

  if (readStamp() === treeHash()) {
    return 0;
  }

  remove(FILES.result); // before the request, so a quick answer cannot be deleted
  write(FILES.now, '');
  if (!listenerAlive()) {
    console.error('No Claude Code session is waiting in this repo. Open one: it reviews when its next turn ends. Then commit again.');
    return 1;
  }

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
  return result.pass ? addFixes(true) : 1;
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
    process.exit(finalize(input));
  }

  process.exit(await listen());
} else {
  console.error('usage: review-stamp.ts listen | finalize | gate');
  process.exit(2);
}
