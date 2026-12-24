import { TEST_FONT, test, expect } from './fixtures';
import { TEST_USER } from '../playwright.config';
import { NOTES_EMPTY_STATE, PHONE_VIEWPORT, createNote } from './helpers';

// The mobile glow eases over 1 s, longer than a hold leaves for polling: computed-style checks
// switch the transition off and assert the target values.
const NO_GLOW_TRANSITION = '.ambient-loading-glow { transition: none !important; }';

test.describe('Smoke Tests', () => {
  test('can see the notes page when authenticated', async ({ page }) => {
    await page.goto('/notes');
    await expect(page).toHaveURL('/notes');
    await expect(page.getByText(NOTES_EMPTY_STATE)).toBeVisible();
  });

  test('the page renders in the pinned test typeface', async ({ page }) => {
    await page.goto('/notes');
    await expect(page.locator('body')).toHaveCSS('font-family', TEST_FONT);
  });

  test('corner glow overlay never intercepts input and stays below dialogs', async ({ page }) => {
    await page.goto('/notes');
    const glow = await page.evaluate(() => {
      const style = getComputedStyle(document.body, '::after');
      return { pointerEvents: style.pointerEvents, position: style.position, zIndex: Number(style.zIndex) };
    });
    expect(glow.pointerEvents).toBe('none');
    expect(glow.position).toBe('fixed');
    // 50 = the z-index of the portaled Radix layers in components/ui/ (dialog, popover, sheet)
    expect(glow.zIndex).toBeLessThan(50);
  });

  test('loading glow never intercepts input and rests faint while idle', async ({ page }) => {
    await page.goto('/notes');
    const loader = page.locator('.ambient-loading-glow');
    await expect(loader).toHaveCSS('pointer-events', 'none');
    await expect(loader).toHaveCSS('opacity', '0.2');
    // The mobile layout rests stronger than desktop.
    await page.setViewportSize(PHONE_VIEWPORT);
    await expect(loader).toHaveCSS('opacity', '0.25');
    // Sized by the phone's width (vmin), not its height, so the band stays in the corner.
    await expect(loader).toHaveCSS('width', `${String(PHONE_VIEWPORT.width * 2.6)}px`);
  });

  test('note navigation emphasises the loading glow on phones only', async ({ page }) => {
    await page.goto('/notes');
    const urlA = await createNote(page, 'Glow phone A', 'a');
    const urlB = await createNote(page, 'Glow phone B', 'b');
    const loader = page.locator('.ambient-loading-glow');

    // Desktop: a navigation is "loading", but keeps today's subtle strength.
    await page.getByRole('link', { name: 'Glow phone A' }).first().click();
    await page.waitForURL(urlA);
    await expect(loader).toHaveClass(/is-loading/);
    await expect(loader).toHaveCSS('opacity', '0.28');
    await expect(loader).not.toHaveClass(/is-active/, { timeout: 3000 });

    // Phone: the same navigation gets stronger and grows around the corner.
    await page.setViewportSize(PHONE_VIEWPORT);
    await page.goto('/notes');
    // The active bottom-nav tab toggles the sidebar sheet with the note list.
    await page.addStyleTag({ content: NO_GLOW_TRANSITION });
    await page.getByRole('button', { name: 'Notizen', exact: true }).click();
    await page.getByRole('link', { name: 'Glow phone B' }).first().click();
    await page.waitForURL(urlB);
    await expect(loader).toHaveClass(/is-loading/);
    await expect(loader).toHaveCSS('opacity', '0.35');
    await expect(loader).toHaveCSS('scale', '1.35');
    // Back to idle it keeps turning for the fade instead of freezing at once.
    await expect(loader).not.toHaveClass(/is-active/, { timeout: 3000 });
    await expect(loader).toHaveClass(/is-settling/);
    await expect(loader).not.toHaveClass(/is-settling/, { timeout: 3000 });
  });

  test('loading glow stays visible after a cached note navigation settles', async ({ page }) => {
    await page.goto('/notes');
    const urlA = await createNote(page, 'Glow A', 'a');
    await createNote(page, 'Glow B', 'b');
    await page.getByRole('link', { name: 'Glow A' }).first().click();
    await page.waitForURL(urlA);
    // Cached navigations settle in milliseconds; without the hold the glow never fades in.
    // Wait just past the fade-in, well inside MIN_VISIBLE_MS.
    await page.waitForTimeout(600);
    await expect(page.locator('.ambient-loading-glow')).toHaveClass(/is-active/);
    await expect(page.locator('.ambient-loading-glow')).not.toHaveClass(/is-active/, { timeout: 3000 });
  });

  test('loading glow pulses once after a todo change without the note loading bar', async ({ page }) => {
    // Phone width: the pulse must stay subtle even where note loads are emphasised.
    await page.setViewportSize(PHONE_VIEWPORT);
    await page.goto('/todos');
    await page.addStyleTag({ content: NO_GLOW_TRANSITION });
    const loader = page.locator('.ambient-loading-glow');
    await expect(loader).not.toHaveClass(/is-active/);
    // The todo board rests fainter than other pages on a phone.
    await expect(loader).toHaveCSS('opacity', '0.1');
    const input = page.getByPlaceholder('Neue Aufgabe…').first();
    await input.fill('Glow todo');
    await input.press('Enter');
    await expect(loader).toHaveClass(/is-active/);
    await expect(loader).not.toHaveClass(/is-loading/);
    await expect(loader).toHaveCSS('opacity', '0.15');
    await expect(page.getByRole('progressbar', { name: 'Notiz wird geladen…', includeHidden: true })).toHaveAttribute('aria-hidden', 'true');
    await expect(loader).not.toHaveClass(/is-active/, { timeout: 3000 });
  });

  test('desktop sidebar renders above the corner glow', async ({ page }) => {
    await page.goto('/notes');
    const glowZ = await page.evaluate(() => Number(getComputedStyle(document.body, '::after').zIndex));
    const sidebarZ = await page.locator('[data-slot="sidebar"]').evaluate((el) => Number(getComputedStyle(el).zIndex));
    expect(sidebarZ).toBeGreaterThan(glowZ);
  });
});

test.describe('Unauthenticated', () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test('redirects unauthenticated user to login', async ({ page }) => {
    await page.goto('/');
    await expect(page).toHaveURL(/\/login/);
  });

  test('can log in and see the notes page', async ({ page }) => {
    await page.goto('/login');
    await page.getByLabel('Benutzername').fill(TEST_USER.username);
    await page.getByLabel('Passwort').fill(TEST_USER.password);
    await page.getByRole('button', { name: 'Anmelden' }).click();
    await expect(page).toHaveURL(/\/notes/, { timeout: 15_000 });
    await expect(page.getByText(NOTES_EMPTY_STATE)).toBeVisible();
  });

  test('setup page redirects to login when users exist', async ({ page }) => {
    await page.goto('/setup');
    await expect(page).toHaveURL(/\/login/);
  });
});
