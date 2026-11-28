import { test, expect, type Page } from '@playwright/test';
import { PHONE_VIEWPORT, deleteAllNotes, deleteAllTodos, apiCreate, goOffline, goOnline, waitForAppHydrated } from './helpers';
import { QUADRANT } from '../../lib/constants';

/**
 * Tapping the "Notizen" / "Aufgaben" tab, returning to the foreground and reconnecting
 * each pull the server state.
 *
 * The (app) layout persists across client navigation, so before this the lists
 * only caught up with another device after the sync button. "Another device" is
 * page.request — it reaches the server directly and leaves this tab's React state
 * and localStorage alone. No test here touches the sync button or reloads, so a
 * pass can only come from the tap.
 */

function sidebarTab(page: Page, label: string) {
  return page.locator('[data-sidebar="header"]').getByRole('link', { name: label, exact: true });
}

function bottomTab(page: Page, label: string) {
  return page
    .getByRole('navigation', { name: 'Hauptnavigation' })
    .getByRole('button', { name: label, exact: true });
}

async function apiRename(page: Page, path: string, title: string): Promise<void> {
  const res = await page.request.put(path, { data: { title } });
  expect(res.ok()).toBe(true);
}

test.describe('Tab tap pulls', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/notes');
    await deleteAllNotes(page);
    await deleteAllTodos(page);
  });

  test('switching to "Aufgaben" shows a todo changed on another device', async ({ page }) => {
    const todoId = await apiCreate(page, '/api/todos', { title: 'Alte Aufgabe', quadrant: QUADRANT.INBOX });
    await page.reload();
    await waitForAppHydrated(page);

    await apiRename(page, `/api/todos/${todoId}`, 'Aufgabe von anderswo');
    await sidebarTab(page, 'Aufgaben').click();

    await expect(page.getByText('Aufgabe von anderswo')).toBeVisible({ timeout: 10_000 });
    await expect(page.getByText('Alte Aufgabe')).toHaveCount(0);
  });

  test('tapping the active "Notizen" tab shows a note changed on another device', async ({ page }) => {
    const noteId = await apiCreate(page, '/api/notes', { title: 'Alte Notiz', content: 'Inhalt', tags: [] });
    await page.reload();
    await waitForAppHydrated(page);
    await expect(page.getByRole('link', { name: 'Alte Notiz' })).toBeVisible();

    await apiRename(page, `/api/notes/${noteId}`, 'Notiz von anderswo');
    await sidebarTab(page, 'Notizen').click();

    await expect(page.getByRole('link', { name: 'Notiz von anderswo' })).toBeVisible({ timeout: 10_000 });
  });

  // Headless pages are always "visible", so the event alone stands in for the
  // app returning from the background.
  test('returning to the foreground shows a note changed on another device', async ({ page }) => {
    const noteId = await apiCreate(page, '/api/notes', { title: 'Alte Notiz', content: 'Inhalt', tags: [] });
    await page.reload();
    await waitForAppHydrated(page);
    await expect(page.getByRole('link', { name: 'Alte Notiz' })).toBeVisible();

    await apiRename(page, `/api/notes/${noteId}`, 'Notiz von anderswo');
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));

    await expect(page.getByRole('link', { name: 'Notiz von anderswo' })).toBeVisible({ timeout: 10_000 });
  });

  test('reconnecting shows a note changed while offline', async ({ page }) => {
    const noteId = await apiCreate(page, '/api/notes', { title: 'Alte Notiz', content: 'Inhalt', tags: [] });
    await page.reload();
    await waitForAppHydrated(page);
    await expect(page.getByRole('link', { name: 'Alte Notiz' })).toBeVisible();

    await goOffline(page);
    await page.evaluate(() => window.dispatchEvent(new Event('offline')));
    await apiRename(page, `/api/notes/${noteId}`, 'Notiz von anderswo');
    await goOnline(page);

    await expect(page.getByRole('link', { name: 'Notiz von anderswo' })).toBeVisible({ timeout: 10_000 });
  });

  test('tapping the active bottom tab on the phone pulls too', async ({ page }) => {
    await page.setViewportSize(PHONE_VIEWPORT);
    const noteId = await apiCreate(page, '/api/notes', { title: 'Alte Notiz', content: 'Inhalt', tags: [] });
    await page.reload();
    await waitForAppHydrated(page);

    await apiRename(page, `/api/notes/${noteId}`, 'Notiz von anderswo');
    // Active tab: opens the sidebar sheet, whose list must already be fresh.
    await bottomTab(page, 'Notizen').click();

    await expect(page.getByRole('link', { name: 'Notiz von anderswo' })).toBeVisible({ timeout: 10_000 });
  });
});
