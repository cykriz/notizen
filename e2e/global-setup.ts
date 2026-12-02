import fs from 'fs/promises';
import path from 'path';
import { IS_CI, TEST_NOTES_ROOT, TEST_NOTES_ROOT_PREFIX, TEST_PORT, WEB_SERVER_COMMAND } from './playwright.config';
import { findOrphanedTestServer } from './orphanTestServer';
import { startPaperlessStub } from './paperlessStub';

function isRunning(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    // EPERM: the process exists but belongs to someone else.
    return (err as NodeJS.ErrnoException).code === 'EPERM';
  }
}

/**
 * Removes the notes roots of earlier runs whose runner is gone. global-teardown.ts only
 * runs when a run ends normally, so a killed run (Ctrl-C, timeout) leaves its root
 * behind; the start of the next run is the first place that is guaranteed to run.
 * Roots of runs still alive (a parallel run) are left alone.
 */
async function removeStaleNotesRoots(): Promise<void> {
  const dir = path.dirname(TEST_NOTES_ROOT);
  const entries = await fs.readdir(dir);
  await Promise.all(
    entries
      .filter((name) => name.startsWith(TEST_NOTES_ROOT_PREFIX))
      .filter((name) => {
        const pid = Number(name.slice(TEST_NOTES_ROOT_PREFIX.length));
        return Number.isInteger(pid) && pid > 0 && !isRunning(pid);
      })
      .map((name) => fs.rm(path.join(dir, name), { recursive: true, force: true })),
  );
}

// The returned function is Playwright's teardown for what this setup started
// (the paperless stub); global-teardown.ts still removes the notes root.
export default async function globalSetup(): Promise<() => Promise<void>> {
  // CI never reuses a server (reuseExistingServer: !IS_CI), so only local runs can hit this.
  const orphan = IS_CI ? null : findOrphanedTestServer(TEST_PORT, WEB_SERVER_COMMAND);
  if (orphan !== null) {
    throw new Error(
      `Port ${TEST_PORT.toString()} is held by a test server that an aborted run left behind. ` +
        `Its data is gone, so every test would fail at login. Stop it, then rerun: kill ${orphan.join(' ')}`,
    );
  }

  await removeStaleNotesRoots();
  await fs.mkdir(TEST_NOTES_ROOT, { recursive: true });
  return await startPaperlessStub();
}
