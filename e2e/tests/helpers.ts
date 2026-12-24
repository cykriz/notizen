import { type Locator, type Page, expect } from '@playwright/test';
import { FAILED_SYNC_DIALOG_TITLE, FAILED_SYNC_OPEN_LABEL } from '../../lib/failedSyncConstants';
import { clearLocalState, readPendingQueue } from './storageHelpers';

/** One phone for every mobile spec, so touch-target and mobile-only-UI assertions
 *  cannot drift apart across files. Below `lg` (1024px), which is where `useIsMobile`
 *  and the mobile-only chrome switch over. */
export const PHONE_VIEWPORT = { width: 390, height: 844 };

/** The part of the page iOS leaves visible above the on-screen keyboard. */
export interface VisibleArea {
  height: number;
  offsetTop: number;
}

/** Fakes what iOS does when the keyboard opens: the visual viewport shrinks and may be panned, the
 *  layout viewport stays. Chromium has no keyboard, so nothing about iOS itself is proven here. */
export async function openKeyboard(page: Page, area: VisibleArea): Promise<void> {
  await page.evaluate(({ height, offsetTop }) => {
    const vv = window.visualViewport;
    if (vv === null) {
      throw new Error('no visualViewport');
    }

    Object.defineProperty(vv, 'height', { configurable: true, get: () => height });
    Object.defineProperty(vv, 'offsetTop', { configurable: true, get: () => offsetTop });
    vv.dispatchEvent(new Event('resize'));
  }, area);
  await expect(page.locator('html')).toHaveAttribute('data-keyboard-open', 'true');
}

/** The bottom bar itself. */
export function mainNav(page: Page): Locator {
  return page.getByRole('navigation', { name: 'Hauptnavigation' });
}

/** A bottom-nav tab, scoped to the bar: "Notizen" also names rows inside the sidebar sheet. */
export function navTab(page: Page, label: string): Locator {
  return mainNav(page).getByRole('button', { name: label, exact: true });
}

/** The empty state of `/notes`. Asserted by more than one spec, and it doubles as a barrier:
 *  it comes from the page component itself, so seeing it means that component has mounted. */
export const NOTES_EMPTY_STATE = 'Wähle eine Notiz aus, um zu beginnen';

/**
 * Collects anything that smells like a hydration mismatch, for the run of one test.
 *
 * Attach in `beforeEach` and assert empty in `afterEach`: every navigation a test
 * makes then guards hydration for free, which matters because these bugs only appear
 * on a reload with client-only state present — never in the assertions a feature test
 * is actually written for. The e2e server runs a production build, so React reports
 * #418 minified, and depending on the tree it arrives as an uncaught error OR only as
 * console.error — hence both channels.
 */
export function watchForHydrationErrors(page: Page): string[] {
  const found: string[] = [];
  const collect = (text: string) => {
    if (/\b418\b|hydrat/i.test(text)) {
      found.push(text);
    }
  };

  page.on('pageerror', (err) => {
    collect(err.message);
  });
  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      collect(msg.text());
    }
  });
  return found;
}

/** Wait for the auto-save PUT to /api/notes/ to complete successfully. */
export async function waitForSave(page: Page): Promise<void> {
  await page.waitForResponse(
    (resp) =>
      resp.url().includes('/api/notes/') &&
      resp.request().method() === 'PUT' &&
      resp.ok(),
    { timeout: 10_000 },
  );
}

/** Create a note, wait for save, return the URL. */
export async function createNote(
  page: Page,
  title: string,
  content: string,
): Promise<string> {
  await page.getByRole('button', { name: /Neue Notiz/ }).click();
  await page.waitForURL(/\/notes\/[^/]+$/, { timeout: 30_000 });
  await expect(page.locator('#note-title')).toHaveValue('Unbenannt', { timeout: 10_000 });
  await page.locator('#note-title').fill(title);
  const saved = waitForSave(page);
  await page.locator('.cm-content').click();
  await page.locator('.cm-content').pressSequentially(content);
  await saved;
  return page.url();
}

/** Create a note and give it one tag path, committing it past the suggestion list. */
export async function createNoteWithTag(
  page: Page,
  title: string,
  content: string,
  tag: string,
): Promise<void> {
  await createNote(page, title, content);
  const tagInput = page.getByPlaceholder('Tags…');
  await tagInput.click();
  await tagInput.fill(tag);
  // Close the suggestion list first — while it is open, Enter picks a suggestion
  // instead of committing what was typed.
  await page.keyboard.press('Escape');
  await page.keyboard.press('Enter');
}

/** Go back online and wait for the app to detect it.
 *  Tries to wait for the health check so `isOnline` flips to true,
 *  but does not fail if the check is slow — the caller's own response
 *  waiter (for the actual PUT/DELETE/POST) is the real gate. */
export async function goOnline(page: Page): Promise<void> {
  const healthOk = page
    .waitForResponse(
      (resp) => resp.url().includes('/api/health') && resp.ok(),
      { timeout: 15_000 },
    )
    .catch(() => undefined);
  await page.context().setOffline(false);
  await page
    .evaluate(() => window.dispatchEvent(new Event('online')))
    .catch(() => undefined);
  await healthOk;
}

/** Go offline safely: waits for all pending network requests (lazy chunks,
 *  RSC payloads) to finish before cutting the connection. Without this,
 *  Next.js throws RuntimeChunkLoadError when an in-flight chunk fetch fails. */
export async function goOffline(page: Page): Promise<void> {
  await page.waitForLoadState('networkidle');
  await page.context().setOffline(true);
}

/** Extract note ID from a /notes/<id> URL. */
export function noteIdFromUrl(url: string): string {
  const match = /\/notes\/([^/?#]+)/.exec(url);
  if (!match) {
    throw new Error(`No note ID in URL: ${url}`);
  }

  return match[1];
}

/** Wait for a queued mutation to appear (auto-save is debounced). */
export async function waitForPendingEntry(page: Page): Promise<void> {
  await expect(async () => {
    expect((await readPendingQueue(page)).length).toBeGreaterThan(0);
  }).toPass({ timeout: 5_000 });
}

/** Click the failed-sync indicator and wait for the inspector to open. */
export async function openFailedSyncDialog(page: Page): Promise<Locator> {
  await page
    .getByRole('button', { name: FAILED_SYNC_OPEN_LABEL })
    .first()
    .click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByText(FAILED_SYNC_DIALOG_TITLE)).toBeVisible({ timeout: 5_000 });
  return dialog;
}

/** Delete all todos via the API and clear localStorage. Without this the board
 *  keeps rows from earlier tests, and a `.first()` locator silently targets the
 *  wrong card. */
export async function deleteAllTodos(page: Page): Promise<void> {
  const res = await page.request.get('/api/todos');
  const todos = (await res.json()) as { id: string }[];
  await Promise.all(todos.map((t) => page.request.delete(`/api/todos/${t.id}`)));
  await clearLocalState(page);
}

/** Delete all notes via the API and clear localStorage so tests
 *  start with a completely clean slate (no stale cache/sync entries). */
export async function deleteAllNotes(page: Page): Promise<void> {
  const res = await page.request.get('/api/notes');
  const notes = (await res.json()) as { id: string }[];
  await Promise.all(
    notes.map((n) => page.request.delete(`/api/notes/${n.id}`)),
  );
  await clearLocalState(page);
}

/**
 * Waits until the layout's mount effects have run — a barrier, not a retry.
 *
 * `useVisualViewportHeight` sets `--app-h` inline on <html> from a mount effect, and
 * `ViewportEffects` sits in the same layout pass as `CommandPaletteClient` and the nav tabs. React
 * flushes a pass's passive effects in one task, so seeing the style from the outside means every
 * layout effect ran — including the one that binds Mod+P. What it does NOT wait for is the
 * palette's lazy chunk, which is exactly the gap the shortcut has to survive.
 */
export async function waitForAppHydrated(page: Page): Promise<void> {
  await expect(page.locator('html')).toHaveAttribute('style', /--app-h/);
}

/** "Another device" creates an entity: page.request reaches the server directly and leaves
 *  this tab's React state and localStorage alone. Returns the new id. */
export async function apiCreate(page: Page, path: string, data: Record<string, unknown>): Promise<string> {
  const res = await page.request.post(path, { data });
  expect(res.ok(), `POST ${path} failed: ${res.status().toString()}`).toBe(true);
  return ((await res.json()) as { id: string }).id;
}

const CLIENT_CHUNK = /_next\/static\/chunks\/.*\.js$/;

/** Aborts every Next.js client JS chunk, so a reload paints the server HTML and React never
 *  starts. `blocked()` is the guard against a vacuous pass: chunks served by a service worker
 *  bypass page.route, so callers must also block service workers. */
export async function blockClientChunks(page: Page): Promise<{ blocked: () => number; unblock: () => Promise<void> }> {
  let blocked = 0;
  await page.route(CLIENT_CHUNK, async (route) => {
    blocked++;
    await route.abort();
  });

  return {
    blocked: () => blocked,
    unblock: async () => {
      await page.unroute(CLIENT_CHUNK);
    },
  };
}
