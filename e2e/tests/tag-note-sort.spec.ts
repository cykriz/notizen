import { test, expect, type Locator, type Page } from '@playwright/test';
import { NOTE_SORT_DIR_LABELS, NOTE_SORT_FIELD_DEFAULT, NOTE_SORT_FIELDS, noteSortFieldLabel } from '../../lib/noteSort';
import { PHONE_VIEWPORT, apiCreate, deleteAllNotes, watchForHydrationErrors } from './helpers';
import { currentLabel } from './tagLocators';

const FOLDER = 'sortierung';
const TITLES = ['Banane', 'Apfel', 'Clementine'];

/** Titles of the note rows in the sidebar list, top to bottom. */
function rowTitles(page: Page) {
  // The title span only: the row also renders a date.
  return page.locator('[data-sidebar="menu-button"][href^="/notes/"] span.font-medium');
}

async function openFolder(page: Page): Promise<void> {
  await page.locator('[data-sidebar="menu-button"]', { hasText: FOLDER }).click();
  await expect(currentLabel(page, FOLDER)).toBeVisible({ timeout: 15_000 });
}

async function pickField(page: Page, field: keyof typeof NOTE_SORT_FIELDS): Promise<void> {
  await page.getByRole('button', { name: /^Sortieren nach/ }).click();
  const row = page.getByRole('button', { name: NOTE_SORT_FIELDS[field].label, exact: true });
  await row.click();
  // A pick closes the popover by itself.
  await expect(row).toBeHidden();
}

test.describe('Tag folder note sort', () => {
  let hydrationErrors: string[];

  test.beforeEach(async ({ page }) => {
    hydrationErrors = watchForHydrationErrors(page);
    await page.goto('/notes');
    await deleteAllNotes(page);
    for (const title of TITLES) {
      await apiCreate(page, '/api/notes', { title, content: 'Inhalt.', tags: [FOLDER] });
    }
    await page.reload();
  });

  test.afterEach(() => {
    expect(hydrationErrors).toEqual([]);
  });

  test('sorts by the chosen field, flips the direction and keeps both across a reload', async ({ page }) => {
    await openFolder(page);
    await expect(page.getByRole('button', { name: noteSortFieldLabel(NOTE_SORT_FIELD_DEFAULT) })).toBeVisible();

    await pickField(page, 'title');
    // Default direction is descending.
    await expect(rowTitles(page)).toHaveText(['Clementine', 'Banane', 'Apfel']);

    await page.getByRole('button', { name: NOTE_SORT_DIR_LABELS.desc, exact: true }).click();
    await expect(rowTitles(page)).toHaveText(['Apfel', 'Banane', 'Clementine']);

    await page.reload();
    await openFolder(page);
    await expect(page.getByRole('button', { name: noteSortFieldLabel('title') })).toBeVisible();
    await expect(page.getByRole('button', { name: NOTE_SORT_DIR_LABELS.asc, exact: true })).toBeVisible();
    await expect(rowTitles(page)).toHaveText(['Apfel', 'Banane', 'Clementine']);
  });

  // Below md both buttons grow their hit area (::after) past their edges. Measured on the
  // ::after boxes: they must not overlap each other or the first note row, or a tap meant for
  // one control lands on its neighbour.
  test('on a phone the sort controls\' hit areas stay apart', async ({ page }) => {
    await page.setViewportSize(PHONE_VIEWPORT);
    // The active bottom-nav tab toggles the sidebar sheet.
    await page.getByRole('button', { name: 'Notizen', exact: true }).click();
    await openFolder(page);

    const hitArea = (l: Locator) =>
      l.evaluate((el) => {
        const box = el.getBoundingClientRect();
        const after = getComputedStyle(el, '::after');
        return {
          left: box.left - parseFloat(after.left),
          right: box.right - parseFloat(after.right),
          bottom: box.bottom - parseFloat(after.bottom),
          height: box.height - parseFloat(after.top) - parseFloat(after.bottom),
        };
      });
    const [field, dir, firstRow] = await Promise.all([
      hitArea(page.getByRole('button', { name: /^Sortieren nach/ })),
      hitArea(page.getByRole('button', { name: NOTE_SORT_DIR_LABELS.desc, exact: true })),
      rowTitles(page).first().evaluate((el) => el.closest('a')?.getBoundingClientRect().top ?? 0),
    ]);
    expect(field.right).toBeLessThanOrEqual(dir.left + 1);
    expect(Math.max(field.bottom, dir.bottom)).toBeLessThanOrEqual(firstRow + 1);
    // Both keep a finger-sized height.
    expect(Math.min(field.height, dir.height)).toBeGreaterThan(40);
  });
});
