import { test, expect } from '@playwright/test';
import { apiCreate, deleteAllNotes } from './helpers';

// Next.js buffers proxied request bodies and caps them at 10 MB by default; above the cap it
// truncates SILENTLY instead of failing. next.config.ts raises the cap via
// experimental.proxyClientMaxBodySize — this test is the only gate that the raise still holds,
// so a Next.js upgrade cannot ship truncated audio/video attachments unnoticed.
const SIZE = 11 * 1024 * 1024;

test.describe('Large attachment upload', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/notes');
    await deleteAllNotes(page);
  });

  test('an attachment above 10 MB passes the proxy intact', async ({ page }) => {
    const noteId = await apiCreate(page, '/api/notes', { title: 'Große Datei', content: 'Inhalt', tags: [] });

    const upload = await page.request.post(`/api/notes/${noteId}/attachments`, {
      multipart: { file: { name: 'gross.bin', mimeType: 'application/octet-stream', buffer: Buffer.alloc(SIZE, 1) } },
    });
    expect(upload.status()).toBe(201);
    const { size } = (await upload.json()) as { size: number };
    expect(size).toBe(SIZE);
  });
});
