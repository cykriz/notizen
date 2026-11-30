import { test, expect, type Locator, type Page } from '@playwright/test';
import { TEST_API_SCOPE } from '../playwright.config';
import { deleteAllNotes, goOffline, goOnline, watchForHydrationErrors } from './helpers';

// The API key's scope folder (lib/apiScope.ts getUiTagScope) leads the tag navigator and
// carries the highlight class. The e2e user is NOTIZEN_API_USER with a usable key
// (playwright.config.ts), so the scope applies to this session.

// Sorts before the scope alphabetically — without the pinning it would be the first row.
const EARLIER_TAG = 'aaa';
const LATER_TAG = 'zzz';

/** The tag navigator's folder rows: menu buttons carrying TagFolderIcon. Note rows are links. */
function folderRows(page: Page): Locator {
  return page.locator('button[data-sidebar="menu-button"]:has(svg.lucide-folder)');
}

async function expectScopeFirst(page: Page): Promise<void> {
  const rows = folderRows(page);
  await expect(rows).toHaveCount(3, { timeout: 15_000 });
  await expect(rows.nth(0)).toContainText(TEST_API_SCOPE);
  await expect(rows.nth(0)).toHaveClass(/text-scope-tag/);
  await expect(rows.nth(1)).toContainText(EARLIER_TAG);
  await expect(rows.nth(1)).not.toHaveClass(/text-scope-tag/);
  await expect(rows.nth(2)).toContainText(LATER_TAG);

  // Exactly one divider in the tag panel, and it sits between the scope row and the next one.
  // Scoped to the menu that holds the folder rows: the header's tab menu has a divider of its own.
  const separator = page.locator('[data-sidebar="menu"]:has(svg.lucide-folder) [data-sidebar="separator"]');
  await expect(separator).toHaveCount(1);
  const [line, first, second] = await Promise.all([separator, rows.nth(0), rows.nth(1)].map((l) => l.boundingBox()));
  expect(line?.y).toBeGreaterThan((first?.y ?? 0) + (first?.height ?? 0) - 1);
  expect(line?.y).toBeLessThan(second?.y ?? 0);
}

test.describe('Scope folder in the tag navigator', () => {
  let hydrationErrors: string[];

  test.beforeEach(async ({ page }) => {
    hydrationErrors = watchForHydrationErrors(page);
    await page.goto('/notes');
    await deleteAllNotes(page);
    for (const tag of [LATER_TAG, TEST_API_SCOPE, EARLIER_TAG]) {
      const res = await page.request.post('/api/notes', { data: { title: tag, content: '', tags: [tag] } });
      expect(res.status()).toBe(201);
    }
    await page.reload();
  });

  test.afterEach(() => {
    expect(hydrationErrors).toEqual([]);
  });

  test('leads its level and is highlighted, online and after an offline reload', async ({ page }) => {
    await expectScopeFirst(page);

    // One more online navigation once the SW controls the page: navigations are network-first,
    // so this is the render the SW caches — the one the offline reload below gets served.
    await page.waitForFunction(() => navigator.serviceWorker.controller !== null, undefined, { timeout: 30_000 });
    await page.reload();
    await expectScopeFirst(page);

    await goOffline(page);
    try {
      await page.reload();
      await expectScopeFirst(page);
    } finally {
      await goOnline(page);
    }
  });
});
