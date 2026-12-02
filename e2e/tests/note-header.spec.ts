import { test, expect } from '@playwright/test';
import { NOTE_FONT_SIZE_LABEL, NOTE_FONT_SIZES } from '../../lib/noteFontConstants';
import { READ_ALOUD_START_LABEL } from '../../lib/ttsConstants';
import { PREVIEW_LABEL } from '../../lib/noteHeaderConstants';
import { PHONE_VIEWPORT, blockClientChunks, createNote, deleteAllNotes } from './helpers';
import { boxOf, fontSizeOf, noteFontVarOf } from './geometry';

test.describe('note header', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/notes');
    await deleteAllNotes(page);
  });

  test('preview button shows only in edit mode; tapping empty preview space edits', async ({ page }) => {
    await createNote(page, 'Kopf', 'Kurzer Inhalt');
    const previewButton = page.getByRole('button', { name: PREVIEW_LABEL, exact: true });

    await expect(previewButton).toBeVisible();
    await previewButton.click();
    await expect(page.locator('.wmde-markdown')).toBeVisible();
    await expect(previewButton).toHaveCount(0);

    // The click target is the full-height scroller around the rendered markdown; well below
    // the one-line content, so no element with a source offset is under the pointer.
    const scroller = page.locator('.wmde-markdown').locator('..');
    const box = await boxOf(scroller);
    const contentBottom = await boxOf(page.locator('.wmde-markdown')).then((b) => b.y + b.height);
    expect(box.y + box.height - contentBottom).toBeGreaterThan(200);
    await page.mouse.click(box.x + box.width / 2, box.y + box.height - 20);
    await expect(page.locator('.cm-content')).toBeVisible();
    await expect(previewButton).toBeVisible();
  });

  test('read-aloud lives in the "…" menu', async ({ page }) => {
    await createNote(page, 'Vorlesen', 'Text zum Vorlesen');
    await expect(page.getByRole('button', { name: READ_ALOUD_START_LABEL, exact: true })).toHaveCount(0);

    await page.getByRole('button', { name: 'Weitere Aktionen' }).click();
    await page.getByRole('button', { name: READ_ALOUD_START_LABEL, exact: true }).click();
    await expect(page.getByRole('button', { name: 'Zurück' })).toBeVisible();
    // The panel's own play button — the share sub-view would also show "Zurück".
    await expect(page.getByRole('button', { name: READ_ALOUD_START_LABEL, exact: true })).toBeVisible();
  });

  test('font size applies to editor and preview, survives reload, keeps layout', async ({ page }) => {
    await createNote(page, 'Schrift', 'Etwas Text');
    const editor = page.locator('.cm-editor');

    await page.getByRole('button', { name: NOTE_FONT_SIZE_LABEL }).click();
    await page.getByRole('button', { name: NOTE_FONT_SIZES.lg.label, exact: true }).click();
    await page.keyboard.press('Escape');

    await expect.poll(() => fontSizeOf(editor)).toBe('18px');
    // The font size must not change the layout: the editor still stretches to the
    // bottom of the viewport instead of shrinking to its text.
    const box = await boxOf(editor);
    const viewportHeight = page.viewportSize()?.height ?? 0;
    expect(box.y + box.height).toBeGreaterThan(viewportHeight - 40);

    await page.reload();
    const preview = page.locator('.wmde-markdown');
    await expect(preview).toBeVisible();
    await expect.poll(() => fontSizeOf(preview)).toBe('18px');
  });

  test('on a phone: header icons match the sidebar size and the tag overlay leaves "…" reachable', async ({ page }) => {
    // Created at desktop width: on a phone "Neue Notiz" sits inside the sidebar sheet.
    await createNote(page, 'Handy', 'Inhalt');
    await page.setViewportSize(PHONE_VIEWPORT);
    const more = page.getByRole('button', { name: 'Weitere Aktionen' });
    // Polled: the resize starts the buttons' `transition-all` from desktop size.
    await expect.poll(async () => (await boxOf(more)).width).toBe(40);
    await expect.poll(async () => (await boxOf(more.locator('svg'))).width).toBe(20);
    expect((await boxOf(page.locator('#note-title'))).width).toBeGreaterThan(120);

    await more.click();
    await page.getByRole('button', { name: 'Tags', exact: true }).click();
    // Clicking "…" again must hit the button, not the overlay lying over it.
    await more.click();
    await expect(page.getByRole('button', { name: 'Teilen', exact: true })).toBeVisible();
  });
});

test.describe('note header — font size before hydration', () => {
  // Mandatory: the SW precaches every /_next/static/ chunk, which would then bypass page.route,
  // let React start, and make the check below pass against the very jump it must catch.
  test.use({ serviceWorkers: 'block' });

  test('the stored font size applies without client JavaScript', async ({ page }) => {
    await page.goto('/notes');
    await deleteAllNotes(page);
    await createNote(page, 'Ohne JS', 'Etwas Text');
    // The SSR'd wrapper: the app's preview itself is client-only (components/MarkdownPreview.tsx).
    const wrapper = page.locator('[data-color-mode]').first();

    // Negative control: no stored choice means the 16px fallback, so 18px below can fail.
    let chunks = await blockClientChunks(page);
    await page.reload();
    expect(await noteFontVarOf(wrapper)).toBe('16px');
    expect(chunks.blocked(), 'no chunk was blocked — React may have started').toBeGreaterThan(0);
    await chunks.unblock();

    await page.reload();
    await page.getByRole('button', { name: NOTE_FONT_SIZE_LABEL }).click();
    await page.getByRole('button', { name: NOTE_FONT_SIZES.lg.label, exact: true }).click();
    await page.keyboard.press('Escape');
    await expect.poll(() => noteFontVarOf(wrapper)).toBe('18px');

    chunks = await blockClientChunks(page);
    await page.reload();
    expect(await noteFontVarOf(wrapper)).toBe('18px');
    expect(chunks.blocked(), 'no chunk was blocked — React may have started').toBeGreaterThan(0);
  });
});
