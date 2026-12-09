import { test, expect, type Locator, type Page } from '@playwright/test';
import { apiCreate, deleteAllNotes, waitForAppHydrated } from './helpers';
import { currentLabel, folderRow } from './tagLocators';
import { TAG_BREADCRUMB_TO_ROOT_LABEL, tagBreadcrumbJumpLabel } from '../../lib/tagConstants';

// Regression for the report "dragging a note onto a folder does not move it — the page
// reloads and the sidebar lands in the note's first tag". A note row is a <Link>: a drop that
// no handler accepts may let the browser follow the link. A window marker set before the drag
// survives only when the page did not reload.
const SOURCE = 'quelle';
const TARGET = 'quelle/ziel';
const MARKER = '__noteDragMarker';
// Only for the "nothing happens" checks — the time a stray navigation gets to start.
const SETTLE_MS = 1500;

async function noteTags(page: Page, id: string): Promise<string[]> {
  const res = await page.request.get(`/api/notes/${id}`);
  expect(res.ok()).toBe(true);
  return ((await res.json()) as { tags: string[] }).tags;
}

function noteRow(page: Page, id: string): Locator {
  return page.locator(`[data-sidebar="menu-button"][href="/notes/${id}"]`);
}

/** Opens folder SOURCE — via the note itself (`open`) or by clicking through from the root. */
async function enterSource(page: Page, id: string, open: boolean): Promise<void> {
  await page.goto(open ? `/notes/${id}` : '/notes');
  await waitForAppHydrated(page);
  if (!open) {
    await folderRow(page, SOURCE).click();
  }

  await expect(currentLabel(page, SOURCE)).toBeVisible({ timeout: 15_000 });
  await expect(noteRow(page, id)).toBeVisible();
}

/** Drags the note row onto `target` and asserts the page neither reloaded nor navigated. */
async function dropAndAssertNoReload(page: Page, id: string, target: Locator): Promise<void> {
  await page.evaluate((key) => Reflect.set(window, key, true), MARKER);
  const before = page.url();

  await noteRow(page, id).dragTo(target);
  await page.waitForTimeout(SETTLE_MS);

  expect(await page.evaluate((key) => Reflect.get(window, key) === true, MARKER), 'page reloaded').toBe(true);
  expect(page.url()).toBe(before);
}

test.describe('Dragging a note row onto a sidebar target', () => {
  let noteId: string;

  test.beforeEach(async ({ page }) => {
    await page.goto('/notes');
    await deleteAllNotes(page);
    noteId = await apiCreate(page, '/api/notes', { title: 'Zieht um', content: 'Inhalt.', tags: [SOURCE] });
    // A second note makes TARGET exist as a child folder of SOURCE.
    await apiCreate(page, '/api/notes', { title: 'Platzhalter', content: 'Inhalt.', tags: [TARGET] });
  });

  test('drop on the main area: the page stays', async ({ page }) => {
    await enterSource(page, noteId, false);
    await dropAndAssertNoReload(page, noteId, page.locator('main'));
  });

  for (const open of [false, true]) {
    const state = open ? 'open' : 'not open';

    test(`child folder, note ${state}: the note moves and the page stays`, async ({ page }) => {
      await enterSource(page, noteId, open);
      await dropAndAssertNoReload(page, noteId, folderRow(page, 'ziel'));
      await expect.poll(() => noteTags(page, noteId)).toEqual([TARGET]);
    });

    test(`back button below root, note ${state}: the note moves to root`, async ({ page }) => {
      await enterSource(page, noteId, open);
      await dropAndAssertNoReload(page, noteId, page.getByRole('button', { name: TAG_BREADCRUMB_TO_ROOT_LABEL }));
      await expect.poll(() => noteTags(page, noteId)).toEqual([]);
    });

    test(`breadcrumb label, note ${state}: nothing happens`, async ({ page }) => {
      await enterSource(page, noteId, open);
      await dropAndAssertNoReload(page, noteId, currentLabel(page, SOURCE));
      expect(await noteTags(page, noteId)).toEqual([SOURCE]);
    });
  }

  test('the back button is marked as a drop target while a note is dragged', async ({ page }) => {
    await enterSource(page, noteId, false);
    const back = page.getByRole('button', { name: TAG_BREADCRUMB_TO_ROOT_LABEL });
    await expect(back).not.toHaveClass(/ring-primary\/40/);

    // Manual mouse steps instead of dragTo: the mark must show mid-drag, before any drop.
    await noteRow(page, noteId).hover();
    await page.mouse.down();
    const box = await page.locator('main').boundingBox();
    expect(box).not.toBeNull();
    await page.mouse.move((box?.x ?? 0) + 50, (box?.y ?? 0) + 50, { steps: 5 });
    await expect(back).toHaveClass(/ring-primary\/40/);
    const ping = back.locator('span[aria-hidden]');
    await expect(ping).toBeVisible();
    // Half the button, centred: the ×2 ping then ends at the button edge, inside the clip.
    // `inset` sizes the layout box; the animation only transforms it, so offsetWidth holds.
    const [pingSize, backSize] = await Promise.all([ping, back].map((l) => l.evaluate((el) => (el as HTMLElement).offsetWidth)));
    expect(pingSize * 2).toBeCloseTo(backSize, 0);

    await page.mouse.up();
    await expect(back).not.toHaveClass(/ring-primary\/40/);
    await expect(back.locator('span[aria-hidden]')).toHaveCount(0);
  });

  // The open note keeps its other tag; the sidebar must follow it up, not jump to that tag.
  test('back button one level deep: an open multi-tag note moves up and the sidebar follows', async ({ page }) => {
    const deepId = await apiCreate(page, '/api/notes', { title: 'Tief', content: 'Inhalt.', tags: ['andere', TARGET] });
    await page.goto(`/notes/${deepId}`);
    await waitForAppHydrated(page);
    // Opened via the note, the sidebar starts in its first tag — click through to TARGET.
    await expect(currentLabel(page, 'andere')).toBeVisible({ timeout: 15_000 });
    await page.getByRole('button', { name: TAG_BREADCRUMB_TO_ROOT_LABEL }).click();
    await folderRow(page, SOURCE).click();
    await folderRow(page, 'ziel').click();
    await expect(currentLabel(page, TARGET)).toBeVisible();

    await dropAndAssertNoReload(page, deepId, page.getByRole('button', { name: tagBreadcrumbJumpLabel(SOURCE) }));
    await expect.poll(() => noteTags(page, deepId)).toEqual(['andere', SOURCE]);
    await expect(currentLabel(page, SOURCE)).toBeVisible();
  });
});
