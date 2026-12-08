import { test, expect, type Locator, type Page } from '@playwright/test';
import { NEW_FOLDER_LABEL } from '../../lib/constants';
import { TAG_BREADCRUMB_TO_ROOT_LABEL } from '../../lib/tagConstants';
import { NOTE_ROW_MENU_LABEL } from '../../lib/noteRowConstants';
import { PHONE_VIEWPORT, apiCreate, deleteAllNotes, watchForHydrationErrors } from './helpers';
import { boxOf } from './geometry';
import { currentLabel } from './tagLocators';

const FOLDER = 'symbolgrößen';
// Below lg, but past md: the width where the row's layout switches used to disagree.
const TABLET_VIEWPORT = { width: 800, height: 1000 };
const LONG_TITLE = 'Eine sehr lange Notiz, deren Titel weit über die Breite der Seitenleiste hinausreicht';

/** A note row's link (the SidebarMenuButton), by its title. */
function noteRow(page: Page, title: string): Locator {
  return page.locator('[data-sidebar="menu-button"][href^="/notes/"]', { hasText: title });
}

async function iconWidth(l: Locator): Promise<number> {
  return (await boxOf(l.locator('svg').first())).width;
}

// On touch the sidebar's toolbar icons are 20px (sidebarIconStyles.ts). The list icons follow the
// same rule: icon buttons in the footer's 40px box, icons at its 20px —
// instead of keeping their desktop 12–16px next to the 20px footer.
test.describe('Sidebar list icons on a phone', () => {
  let hydrationErrors: string[];

  test.beforeEach(async ({ page }) => {
    hydrationErrors = watchForHydrationErrors(page);
    await page.goto('/notes');
    await deleteAllNotes(page);
    const id = await apiCreate(page, '/api/notes', { title: LONG_TITLE, content: 'Inhalt.', tags: [FOLDER] });
    // With an attachment the action cluster is at its widest: paperclip count plus two buttons.
    const upload = await page.request.post(`/api/notes/${id}/attachments`, {
      multipart: { file: { name: 'hinweis.txt', mimeType: 'text/plain', buffer: Buffer.from('Hinweis') } },
    });
    expect(upload.ok()).toBe(true);
    await page.setViewportSize(PHONE_VIEWPORT);
    await page.reload();
    // The active bottom-nav tab toggles the sidebar sheet.
    await page.getByRole('button', { name: 'Notizen', exact: true }).click();
  });

  test.afterEach(() => {
    expect(hydrationErrors).toEqual([]);
  });

  test('list icons and icon buttons match the footer', async ({ page }) => {
    const footerIcon = page.getByRole('button', { name: NEW_FOLDER_LABEL, exact: true });
    const folderRow = page.locator('[data-sidebar="menu-button"]', { hasText: FOLDER });
    await expect(folderRow).toBeVisible({ timeout: 15_000 });
    expect(await iconWidth(folderRow)).toBe(20);
    expect(await iconWidth(folderRow)).toBe(await iconWidth(footerIcon));

    await folderRow.click();
    await expect(currentLabel(page, FOLDER)).toBeVisible({ timeout: 15_000 });
    // The breadcrumb above the list shares the folder rows' size.
    const stepUp = page.getByRole('button', { name: TAG_BREADCRUMB_TO_ROOT_LABEL, exact: true });
    expect(await iconWidth(stepUp)).toBe(20);

    // Every icon button — footer, breadcrumb, the row's "…" trigger — has the same touch box.
    const menu = page.getByRole('button', { name: NOTE_ROW_MENU_LABEL, exact: true });
    expect(await iconWidth(menu)).toBe(20);
    const footerBox = await boxOf(footerIcon);
    for (const button of [stepUp, menu]) {
      const box = await boxOf(button);
      expect([box.width, box.height]).toEqual([footerBox.width, footerBox.height]);
    }
    // The paperclip is an indicator beside its count, sized to the text, 4px before the trigger.
    const paperclip = menu.locator('..').locator('svg.lucide-paperclip');
    expect((await boxOf(paperclip)).width).toBe(16);
    const [badgeBox, menuBox] = await Promise.all([boxOf(paperclip.locator('..')), boxOf(menu)]);
    expect(menuBox.x - (badgeBox.x + badgeBox.width)).toBe(4);

    // Pin and delete live in the trigger's menu.
    await menu.click();
    await expect(page.getByRole('button', { name: 'Notiz anheften', exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Notiz löschen', exact: true })).toBeVisible();
  });

  // At a tablet width too: the sidebar is a touch Sheet up to lg, so the row keeps its actions
  // visible and its title clear of them there as well.
  for (const viewport of [PHONE_VIEWPORT, TABLET_VIEWPORT]) {
    test(`a long title stays clear of the row actions at ${viewport.width.toString()}px`, async ({ page }) => {
      await page.setViewportSize(viewport);
      await page.locator('[data-sidebar="menu-button"]', { hasText: FOLDER }).click();
      await expect(currentLabel(page, FOLDER)).toBeVisible({ timeout: 15_000 });

      const title = noteRow(page, LONG_TITLE).locator('span.font-medium');
      const actions = page.getByRole('button', { name: NOTE_ROW_MENU_LABEL, exact: true }).locator('..');
      await expect(actions.getByRole('button')).toHaveCSS('opacity', '1');
      const [titleBox, actionsBox] = await Promise.all([boxOf(title), boxOf(actions)]);
      expect(titleBox.x + titleBox.width).toBeLessThanOrEqual(actionsBox.x);
      // The title runs up to the controls (count + trigger), not a fixed reserve before them.
      expect(actionsBox.x - (titleBox.x + titleBox.width)).toBeLessThan(16);
    });
  }

  test('a title without attachments runs up to the trigger, and the highlight spans the row', async ({ page }) => {
    const title = 'Ohne Anhang, aber mit einem Titel, der deutlich länger als die Seitenleiste ist';
    await apiCreate(page, '/api/notes', { title, content: 'Inhalt.', tags: [FOLDER] });
    await page.reload();
    await page.getByRole('button', { name: 'Notizen', exact: true }).click();
    await page.locator('[data-sidebar="menu-button"]', { hasText: FOLDER }).click();
    await expect(currentLabel(page, FOLDER)).toBeVisible({ timeout: 15_000 });

    const link = noteRow(page, title);
    const item = page.locator('[data-slot="sidebar-menu-item"]', { has: link });
    const menu = item.getByRole('button', { name: NOTE_ROW_MENU_LABEL, exact: true });
    const [titleBox, menuBox] = await Promise.all([boxOf(link.locator('span.font-medium')), boxOf(menu)]);
    expect(menuBox.x - (titleBox.x + titleBox.width)).toBeLessThan(16);

    // Open the note: the active highlight is painted by the row, across title and trigger.
    await link.click();
    await page.getByRole('button', { name: 'Notizen', exact: true }).click();
    await expect(item).not.toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
    await expect(link).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
  });
});
