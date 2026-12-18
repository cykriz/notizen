import { test, expect } from '@playwright/test';
import { TEST_API_KEY, TEST_PORT } from '../playwright.config';
import { STUB_DOCS, STUB_TASK } from '../paperlessStub';
import { SYNC_DONE_TITLE, SYNC_ERROR_TITLE, SYNC_IDLE_LABEL } from '../../lib/syncStatusConstants';
import { boxOf } from './geometry';
import { goOffline, goOnline } from './helpers';

// The paperless passthrough (lib/paperlessClient.ts) against the stub from
// global-setup. The "unconfigured" side (hidden tab, 503) is unit-tested
// (app/(app)/navTabs.test.ts, lib/paperlessClient.test.ts): this server runs with one env.

const BASE = `http://localhost:${TEST_PORT.toString()}`;
const [electricity] = STUB_DOCS;

test.describe('paperless documents', () => {
  test('the sidebar lists and searches documents; one opens in the main view with preview and download', async ({ page }) => {
    await page.goto('/notes');
    await page.getByRole('link', { name: 'Dokumente' }).click();
    await expect(page).toHaveURL(/\/documents$/);
    // The sidebar swaps the note list for the document list.
    await expect(page.getByRole('button', { name: 'Neue Notiz' })).toHaveCount(0);
    await expect(page.getByText('Wähle ein Dokument aus')).toBeVisible();

    const rows = page.getByTestId('document-row');
    await expect(rows).toHaveCount(STUB_DOCS.length);

    // A word inside a title matches as a substring, not only as a whole word.
    await page.getByRole('searchbox').fill('vertra');
    await expect(rows).toHaveCount(1);
    await expect(rows.first()).toContainText('Mietvertrag');

    // A word prefix ("strom" of "Stromrechnung") — full-text `query` would find nothing.
    await page.getByRole('searchbox').fill('strom');
    await expect(rows).toHaveCount(1);
    await expect(rows.first()).toContainText(electricity.title);
    await expect(rows.first()).toContainText('Stadtwerke');
    await expect(rows.first()).toContainText('finanzen');

    const preview = page.waitForResponse((r) => r.url().endsWith(`/api/paperless/documents/${String(electricity.id)}/preview`));
    await rows.first().click();
    await expect(page).toHaveURL(new RegExp(`/documents/${String(electricity.id)}$`));
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(electricity.title);
    await expect(rows.first()).toHaveAttribute('data-active', 'true');
    expect((await preview).status()).toBe(200);
    await expect(page.getByTestId('document-preview')).toBeVisible();

    // Icon-only actions, named for assistive tech: open in a new tab (iOS shows only page 1 inline) and download.
    const open = page.getByRole('link', { name: 'PDF öffnen' });
    await expect(open).toHaveAttribute('target', '_blank');
    await expect(open).toHaveAttribute('href', `/api/paperless/documents/${String(electricity.id)}/preview`);
    await expect(page.getByRole('link', { name: 'Herunterladen' })).toHaveText('');

    const download = page.waitForEvent('download');
    await page.getByRole('link', { name: 'Herunterladen' }).click();
    expect((await download).suggestedFilename()).toBe(electricity.original_file_name);
  });

  // The header is one strip of equal icon squares: three tabs, then the sync
  // indicator — same size, same vertical centre, nothing overlapping.
  test('header tabs are icon squares lined up with the sync indicator', async ({ page }) => {
    await page.goto('/notes');
    const header = page.locator('[data-sidebar="header"]');
    const tabs = header.locator('[data-sidebar="menu-button"]');
    await expect(tabs).toHaveCount(3);
    const sync = await boxOf(header.getByRole('button').last());
    const boxes = await Promise.all([0, 1, 2].map((i) => boxOf(tabs.nth(i))));
    for (const box of boxes) {
      expect(box.width).toBe(sync.width);
      expect(box.height).toBe(sync.height);
      expect(box.y + box.height / 2).toBeCloseTo(sync.y + sync.height / 2, 0);
    }

    expect(boxes[2].x + boxes[2].width).toBeLessThanOrEqual(sync.x);
    // Order: Notizen, Dokumente, divider, Aufgaben.
    await expect(tabs).toHaveText(['Notizen', 'Dokumente', 'Aufgaben']);
    const divider = await boxOf(header.locator('[data-slot="sidebar-separator"]'));
    expect(divider.height).toBeGreaterThan(0);
    expect(divider.height).toBeLessThanOrEqual(boxes[2].height);
    expect(divider.x).toBeGreaterThan(boxes[1].x + boxes[1].width);
    expect(divider.x + divider.width).toBeLessThan(boxes[2].x);
    // Same icon size in every control of the row.
    const iconSizes = await header.locator('svg').evaluateAll((svgs) => svgs.map((s) => s.getBoundingClientRect().width));
    expect(new Set(iconSizes)).toEqual(new Set([16]));
    // Labels stay as accessible names, not as visible text.
    await expect(header.getByRole('link', { name: 'Dokumente' })).toBeVisible();
    await expect(header.getByText('Dokumente', { exact: true })).toHaveClass(/sr-only/);
  });

  test('below lg the header controls are finger-sized', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 800 });
    await page.goto('/notes');
    // A tap on the active bottom tab opens the sidebar sheet.
    await page.getByRole('navigation', { name: 'Hauptnavigation' }).getByRole('button', { name: 'Notizen' }).click();
    const header = page.locator('[data-mobile="true"] [data-sidebar="header"]');
    const tabs = header.locator('[data-sidebar="menu-button"]');
    await expect(tabs).toHaveCount(3);
    const sync = await boxOf(header.getByRole('button').last());
    expect(sync.width).toBe(40);
    for (const i of [0, 1, 2]) {
      expect((await boxOf(tabs.nth(i))).width).toBe(40);
    }

    const iconSizes = await header.locator('svg').evaluateAll((svgs) => svgs.map((s) => s.getBoundingClientRect().width));
    expect(new Set(iconSizes)).toEqual(new Set([20]));

    // The footer follows the same rule: 40px icon buttons and actions, 20px icons.
    const footer = page.locator('[data-mobile="true"] [data-sidebar="footer"]');
    const buttons = await footer.getByRole('button').evaluateAll((els) => els.map((b) => b.getBoundingClientRect().height));
    expect(buttons.length).toBeGreaterThan(1);
    expect(new Set(buttons)).toEqual(new Set([40]));
    const footerIcons = await footer.locator('svg').evaluateAll((svgs) => svgs.map((s) => s.getBoundingClientRect().width));
    expect(new Set(footerIcons)).toEqual(new Set([20]));
  });

  test('below lg the PDF preview spans the full width, without a frame', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 800 });
    await page.goto(`/documents/${String(electricity.id)}`);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(electricity.title);
    const frame = page.getByTestId('document-preview');
    const box = await boxOf(frame);
    expect(box.x).toBe(0);
    expect(box.width).toBe(390);
    await expect(frame).toHaveCSS('border-top-width', '0px');
    await expect(frame).toHaveCSS('border-radius', '0px');
    // The info row keeps the whole title readable: the buttons wrap below it.
    const heading = await boxOf(page.getByRole('heading', { level: 1 }));
    const download = await boxOf(page.getByRole('link', { name: 'Herunterladen' }));
    expect(download.y).toBeGreaterThanOrEqual(heading.y + heading.height);
  });

  test('replies are no-store and the service worker caches none of them', async ({ page, request }) => {
    for (const path of ['/api/paperless/documents', `/api/paperless/documents/${String(electricity.id)}/thumb`]) {
      const res = await request.get(path);
      expect(res.status()).toBe(200);
      expect(res.headers()['cache-control']).toBe('no-store');
    }

    await page.goto('/documents');
    await page.waitForFunction(() => navigator.serviceWorker.controller !== null, undefined, { timeout: 30_000 });
    // A second load under SW control: whatever the SW would cache, it caches now.
    await page.reload();
    await expect(page.getByTestId('document-row')).toHaveCount(STUB_DOCS.length);
    await page.waitForLoadState('networkidle');

    const cached = await page.evaluate(async () => {
      const urls: string[] = [];
      for (const name of await caches.keys()) {
        const cache = await caches.open(name);
        urls.push(...(await cache.keys()).map((r) => r.url));
      }

      return urls;
    });
    expect(cached.length).toBeGreaterThan(0);
    expect(cached.filter((u) => u.includes('/api/paperless/'))).toEqual([]);

    // The document page itself may be cached as a navigation, but only as a shell:
    // its metadata is fetched in the browser, never rendered into the HTML.
    await page.goto(`/documents/${String(electricity.id)}`);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(electricity.title);
    await page.waitForLoadState('networkidle');
    const cachedHtml = await page.evaluate(async () => {
      const bodies: string[] = [];
      for (const name of await caches.keys()) {
        const cache = await caches.open(name);
        for (const req of await cache.keys()) {
          if (new URL(req.url).pathname.startsWith('/documents')) {
            bodies.push(await (await cache.match(req))?.text() ?? '');
          }
        }
      }

      return bodies;
    });
    expect(cachedHtml.length).toBeGreaterThan(0);
    for (const html of cachedHtml) {
      expect(html).not.toContain(electricity.title);
      expect(html).not.toContain('Stadtwerke');
    }
  });

  test('offline, the view shows the online-only hint instead of a list', async ({ page }) => {
    await page.goto('/documents');
    await expect(page.getByTestId('document-row')).toHaveCount(STUB_DOCS.length);

    await goOffline(page);
    try {
      await expect(page.getByText('Dokumente sind nur online verfügbar')).toBeVisible();
      await expect(page.getByTestId('document-row')).toHaveCount(0);
    } finally {
      await goOnline(page);
    }
  });

  test('the routes work with the API key and are in the OpenAPI spec', async ({ playwright }) => {
    const keyApi = await playwright.request.newContext({
      baseURL: BASE,
      storageState: { cookies: [], origins: [] },
      extraHTTPHeaders: { Authorization: `Bearer ${TEST_API_KEY}` },
    });
    try {
      const detail = await keyApi.get(`/api/paperless/documents/${String(electricity.id)}`);
      expect(detail.status()).toBe(200);
      const body = (await detail.json()) as Record<string, unknown>;
      expect(body).toMatchObject({ title: electricity.title, content: electricity.content, documentType: 'Rechnung' });
      expect(body).not.toHaveProperty('owner');

      expect((await keyApi.get('/api/paperless/documents/999')).status()).toBe(404);
      expect((await keyApi.get('/api/paperless/documents/abc')).status()).toBe(400);

      // Upload: an extra `tags` field is dropped — the stub rejects anything but a lone `document`.
      const upload = await keyApi.post('/api/paperless/documents', {
        multipart: { file: { name: 'scan.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4') }, tags: '99' },
      });
      expect(upload.status()).toBe(202);
      expect(await upload.json()).toEqual({ task: STUB_TASK });
      expect((await keyApi.post('/api/paperless/documents', { multipart: { tags: '99' } })).status()).toBe(400);

      const spec = (await (await keyApi.get('/api/openapi.json')).json()) as { paths: Record<string, unknown> };
      expect(Object.keys(spec.paths)).toEqual(expect.arrayContaining([
        '/api/paperless/documents',
        '/api/paperless/documents/{id}',
        '/api/paperless/documents/{id}/{variant}',
      ]));
    } finally {
      await keyApi.dispose();
    }
  });
  // The cloud button on /documents also reloads the list: a document scanned after the
  // view opened shows up on a press, without a page reload. page.route stands in for the
  // newly scanned document, so the shared stub stays untouched for parallel tests.
  test('the sync button reloads the document list', async ({ page }) => {
    await page.goto('/documents');
    const rows = page.getByTestId('document-row');
    await expect(rows).toHaveCount(STUB_DOCS.length);

    const scanned = { id: 99, title: 'Frisch gescannt', originalFileName: 'scan.pdf', created: '2026-12-18', pageCount: 1, correspondent: null, documentType: null, tags: [] };
    await page.route('**/api/paperless/documents?*', async (route) => {
      const upstream = await route.fetch();
      const body = (await upstream.json()) as { results: unknown[] };
      await route.fulfill({ response: upstream, json: { ...body, results: [scanned, ...body.results] } });
    });

    const sync = page.locator('[data-sidebar="header"]').getByRole('button', { name: SYNC_IDLE_LABEL });
    await sync.click();
    await expect(rows.filter({ hasText: scanned.title })).toHaveCount(1);
    await expect(sync).toHaveAttribute('title', SYNC_DONE_TITLE);

    // A failed reload is not reported as success.
    await page.unroute('**/api/paperless/documents?*');
    await page.route('**/api/paperless/documents?*', async (route) => {
      await route.fulfill({ status: 500, json: { error: 'Internal Server Error' } });
    });
    await sync.click();
    await expect(sync).toHaveAttribute('title', SYNC_ERROR_TITLE);
  });
});
