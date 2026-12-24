import { test as base } from '@playwright/test';

export * from '@playwright/test';

/** Arial and Liberation Sans share their glyph widths: macOS has the one, the CI runner the other. */
export const TEST_FONT = 'Arial, "Liberation Sans"';

/**
 * Playwright's `test` with one typeface on every machine. The app's `system-ui` is San
 * Francisco on macOS but the much wider DejaVu Sans on the Linux runner, so width-dependent
 * assertions passed locally and failed in CI.
 *
 * Wraps `browser.newContext`, which also creates the default context, so contexts a spec
 * opens itself are covered too. An adopted stylesheet leaves the DOM as the server sent it,
 * which hydration needs.
 */
export const test = base.extend<object, object>({
  browser: [
    async ({ browser }, provide) => {
      const newContext = browser.newContext.bind(browser);
      browser.newContext = async (options) => {
        const context = await newContext(options);
        await context.addInitScript((font) => {
          const sheet = new CSSStyleSheet();
          sheet.replaceSync(`:root { --font-sans: ${font}; } body { font-family: ${font}; }`);
          document.adoptedStyleSheets.push(sheet);
        }, TEST_FONT);
        return context;
      };

      await provide(browser);
    },
    { scope: 'worker' },
  ],
});
