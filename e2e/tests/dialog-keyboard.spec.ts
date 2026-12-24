import { test, expect, type Locator, type Page } from './fixtures';
import { CANCEL_LABEL, CREATE_LABEL, NEW_FOLDER_LABEL, QUADRANT } from '../../lib/constants';
import { FOLDER_NAME_PLACEHOLDER } from '../../lib/tagConstants';
import {
  PHONE_VIEWPORT,
  type VisibleArea,
  apiCreate,
  deleteAllNotes,
  deleteAllTodos,
  navTab,
  openKeyboard,
  waitForAppHydrated,
} from './helpers';
import { boxOf } from './geometry';

// Every dialog sits in the frame that DialogContent (components/ui/dialog.tsx) sizes to the area
// above the on-screen keyboard. `toBeInViewport` only knows the layout viewport, which the keyboard
// does not shrink, so the boxes are compared with the emulated area instead.

/** How far the element sticks out of the visible area, in px; 0 = fully visible. */
async function hiddenBy(locator: Locator, area: VisibleArea): Promise<number> {
  const box = await boxOf(locator);
  const above = area.offsetTop - box.y;
  const below = box.y + box.height - (area.offsetTop + area.height);
  return Math.max(0, above, below);
}

/** Polled: the viewport hook updates in a rAF, and the dialog zooms in. */
async function expectVisible(locator: Locator, area: VisibleArea): Promise<void> {
  await expect.poll(() => hiddenBy(locator, area)).toBe(0);
}

async function openFolderDialog(page: Page): Promise<Locator> {
  const phone = (page.viewportSize()?.width ?? 0) <= PHONE_VIEWPORT.width;
  await page.goto('/notes');
  await waitForAppHydrated(page);
  if (phone) {
    // On the phone the sidebar is a sheet behind the active tab.
    await navTab(page, 'Notizen').click();
  }

  await page.getByRole('button', { name: NEW_FOLDER_LABEL, exact: true }).click();
  const dialog = page.getByRole('dialog', { name: NEW_FOLDER_LABEL });
  await expect(dialog.getByPlaceholder(FOLDER_NAME_PLACEHOLDER)).toBeFocused();
  return dialog;
}

test.describe('Dialogs above the on-screen keyboard', () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize(PHONE_VIEWPORT);
  });

  // The last one is panned all the way: the visible area ends at the bottom of the page.
  for (const offsetTop of [0, 100, PHONE_VIEWPORT.height - 330]) {
    test(`the folder dialog fits, page panned by ${String(offsetTop)}px`, async ({ page }) => {
      const area = { height: 330, offsetTop };
      const dialog = await openFolderDialog(page);
      await openKeyboard(page, area);

      await expectVisible(dialog.getByPlaceholder(FOLDER_NAME_PLACEHOLDER), area);
      await expectVisible(dialog.getByRole('button', { name: CANCEL_LABEL, exact: true }), area);
      await expectVisible(dialog.getByRole('button', { name: CREATE_LABEL, exact: true }), area);
    });
  }

  test('a dialog taller than the visible area reveals its focused field and scrolls', async ({ page }) => {
    const area = { height: 130, offsetTop: 0 };
    const dialog = await openFolderDialog(page);
    const input = dialog.getByPlaceholder(FOLDER_NAME_PLACEHOLDER);
    await openKeyboard(page, area);
    await expectVisible(input, area);

    // Without the reveal the input really would be hidden, or the line above proves nothing.
    const frame = page.locator('[data-slot="dialog-frame"]');
    await frame.evaluate((el) => {
      el.scrollTop = 0;
    });
    expect(await hiddenBy(input, area)).toBeGreaterThan(0);

    await frame.evaluate((el) => {
      el.scrollTop = el.scrollHeight;
    });
    await expectVisible(dialog.getByRole('button', { name: CREATE_LABEL, exact: true }), area);
  });

  test('the todo dialog keeps title and buttons, the note picker its search field', async ({ page }) => {
    const area = { height: 330, offsetTop: 100 };
    await page.goto('/todos');
    await deleteAllTodos(page);
    await deleteAllNotes(page);
    await apiCreate(page, '/api/todos', { title: 'Tastatur', quadrant: QUADRANT.INBOX });
    await apiCreate(page, '/api/notes', { title: 'Verknüpfbar', content: '', tags: [] });
    await page.reload();
    await waitForAppHydrated(page);

    await page.locator('[data-todo-id]').filter({ hasText: 'Tastatur' }).click();
    const dialog = page.getByRole('dialog', { name: 'Aufgabe bearbeiten' });
    await expect(dialog).toBeVisible();
    await openKeyboard(page, area);
    await expectVisible(dialog.getByRole('heading', { name: 'Aufgabe bearbeiten' }), area);
    await expectVisible(dialog.getByRole('button', { name: 'Speichern' }), area);

    await dialog.getByRole('button', { name: 'Notiz verknüpfen' }).click();
    await expectVisible(page.getByPlaceholder('Notiz suchen…'), area);
  });

  test('the palette keeps its top edge on the phone', async ({ page }) => {
    await page.goto('/notes');
    await waitForAppHydrated(page);
    await navTab(page, 'Suchen').click();
    await expect(page.getByPlaceholder('Suchen…')).toBeVisible();
    const top = async () => (await boxOf(page.locator('[data-slot="dialog-content"]'))).y;
    await expect.poll(top).toBe(16);
    await openKeyboard(page, { height: 430, offsetTop: 0 });
    await expect.poll(top).toBe(16);
  });
});

for (const viewport of [PHONE_VIEWPORT, { width: 1280, height: 720 }]) {
  test(`without a keyboard a dialog is centred at ${String(viewport.width)}px`, async ({ page }) => {
    await page.setViewportSize(viewport);
    const dialog = await openFolderDialog(page);
    const offCentre = async () => {
      const box = await boxOf(dialog);
      return Math.max(
        Math.abs(box.x + box.width / 2 - viewport.width / 2),
        Math.abs(box.y + box.height / 2 - viewport.height / 2),
      );
    };
    await expect.poll(offCentre).toBeLessThanOrEqual(1);
  });
}
