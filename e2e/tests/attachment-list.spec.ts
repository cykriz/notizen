import { test, expect, type Page } from '@playwright/test';
import { createNote, deleteAllNotes, noteIdFromUrl, waitForSave, watchForHydrationErrors } from './helpers';

const NOTE_TITLE = 'Notiz mit Anhangsliste';
const FILE_NAME = 'punkt.png';
// 1×1 PNG.
const PNG = Buffer.from(
  '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c6300010000000500010d0a2db40000000049454e44ae426082',
  'hex',
);

function attachmentList(page: Page) {
  return page.getByRole('list', { name: 'Anhänge' });
}

function listItem(page: Page) {
  return attachmentList(page).getByRole('listitem').filter({ hasText: FILE_NAME });
}

async function uploadViaMenu(page: Page): Promise<string> {
  await page.getByRole('button', { name: 'Weitere Aktionen' }).click();
  const chooser = page.waitForEvent('filechooser');
  const uploaded = page.waitForResponse(
    (r) => r.url().includes('/attachments') && r.request().method() === 'POST' && r.status() === 201,
  );
  await page.getByRole('button', { name: 'Datei anhängen' }).click();
  await (await chooser).setFiles({ name: FILE_NAME, mimeType: 'image/png', buffer: PNG });
  const att = (await (await uploaded).json()) as { id: string };
  await page.keyboard.press('Escape');
  return att.id;
}

test.describe('Attachment list', () => {
  let hydrationErrors: string[];

  test.beforeEach(async ({ page }) => {
    hydrationErrors = watchForHydrationErrors(page);
    await page.goto('/notes');
    await deleteAllNotes(page);
  });

  test.afterEach(() => {
    expect(hydrationErrors).toEqual([]);
  });

  test('unlinked upload is listed, moves into the text and back without losing the file', async ({ page }) => {
    await createNote(page, NOTE_TITLE, 'Text ohne Link');
    const noteId = noteIdFromUrl(page.url());
    const editor = page.locator('.cm-content');
    const downloadUrl = (attId: string) => `/api/notes/${noteId}/attachments/${attId}/download`;

    // Menu upload only attaches: the file is listed, the body stays untouched.
    const attId = await uploadViaMenu(page);
    await expect(listItem(page)).toBeVisible();
    await expect(listItem(page).getByRole('img', { name: FILE_NAME })).toHaveAttribute('src', downloadUrl(attId));
    await expect(editor).not.toContainText('/download');
    // Layout: the thumbnail sits above the row with the file name.
    const thumb = await listItem(page).getByRole('img', { name: FILE_NAME }).boundingBox();
    const name = await listItem(page).getByText(FILE_NAME, { exact: true }).boundingBox();
    expect(thumb).not.toBeNull();
    expect(name).not.toBeNull();
    expect((thumb?.y ?? 0) + (thumb?.height ?? 0)).toBeLessThanOrEqual(name?.y ?? 0);

    // "In Text einfügen" writes the image link; the item leaves the list.
    const saved = waitForSave(page);
    await listItem(page).getByRole('button', { name: 'In Text einfügen' }).click();
    await expect(editor).toContainText(`![${FILE_NAME}](${downloadUrl(attId)})`);
    await saved;
    await expect(attachmentList(page)).toHaveCount(0);

    // Removing the link only unlinks: the file returns to the list, also after a reload.
    await editor.click();
    await page.keyboard.press('ControlOrMeta+a');
    const unlinkedSave = waitForSave(page);
    await page.keyboard.type('Text ohne Link');
    await unlinkedSave;
    await expect(listItem(page)).toBeVisible();

    await page.reload();
    await expect(listItem(page)).toBeVisible({ timeout: 15_000 });
    const download = await page.request.get(downloadUrl(attId));
    expect(download.status()).toBe(200);
  });

  test('a PUT with a new body never removes attachments', async ({ page }) => {
    await createNote(page, NOTE_TITLE, 'Text');
    const noteId = noteIdFromUrl(page.url());
    const upload = await page.request.post(`/api/notes/${noteId}/attachments`, {
      multipart: { file: { name: FILE_NAME, mimeType: 'image/png', buffer: PNG } },
    });
    expect(upload.ok()).toBe(true);
    const { id: attId } = (await upload.json()) as { id: string };
    const link = `![${FILE_NAME}](/api/notes/${noteId}/attachments/${attId}/download)`;

    for (const content of [link, 'Link entfernt', '']) {
      const put = await page.request.put(`/api/notes/${noteId}`, { data: { content } });
      expect(put.ok()).toBe(true);
      const list = await page.request.get(`/api/notes/${noteId}/attachments`);
      expect(((await list.json()) as { id: string }[]).map((a) => a.id)).toEqual([attId]);
    }
  });
});
