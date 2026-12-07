import { test, expect, type Locator, type Page } from '@playwright/test';
import { NEW_FOLDER_LABEL } from '../../lib/constants';
import { TAG_BREADCRUMB_TO_ROOT_LABEL } from '../../lib/tagConstants';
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

    // Every icon button — footer, breadcrumb, row action — has the same touch box and gap.
    const pin = page.getByRole('button', { name: 'Notiz anheften', exact: true });
    expect(await iconWidth(pin)).toBe(20);
    const footerBox = await boxOf(footerIcon);
    for (const button of [stepUp, pin]) {
      const box = await boxOf(button);
      expect([box.width, box.height]).toEqual([footerBox.width, footerBox.height]);
    }
    const del = page.getByRole('button', { name: 'Notiz löschen', exact: true });
    const [pinBox, delBox] = await Promise.all([boxOf(pin), boxOf(del)]);
    expect(delBox.x - (pinBox.x + pinBox.width)).toBe(4);
    // The paperclip is an indicator beside its count, sized to the text.
    expect((await boxOf(pin.locator('..').locator('svg.lucide-paperclip'))).width).toBe(16);
  });

  // At a tablet width too: the sidebar is a touch Sheet up to lg, so the row keeps its actions
  // visible and its title clear of them there as well.
  for (const viewport of [PHONE_VIEWPORT, TABLET_VIEWPORT]) {
    test(`a long title stays clear of the row actions at ${viewport.width.toString()}px`, async ({ page }) => {
      await page.setViewportSize(viewport);
      await page.locator('[data-sidebar="menu-button"]', { hasText: FOLDER }).click();
      await expect(currentLabel(page, FOLDER)).toBeVisible({ timeout: 15_000 });

      const title = noteRow(page, LONG_TITLE).locator('span.font-medium');
      const actions = page.getByRole('button', { name: 'Notiz anheften', exact: true }).locator('..');
      await expect(actions).toHaveCSS('opacity', '1');
      const [titleBox, actionsBox] = await Promise.all([boxOf(title), boxOf(actions)]);
      expect(titleBox.x + titleBox.width).toBeLessThanOrEqual(actionsBox.x);
    });
  }
});
