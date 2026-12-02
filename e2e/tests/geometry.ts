import type { Locator } from '@playwright/test';

/** The element's rendered box, or a hard failure. An absent box must never read as a
 *  passing position — which is what any `?? fallback` on `boundingBox()` would do. */
export async function boxOf(locator: Locator): Promise<{ x: number; y: number; width: number; height: number }> {
  const box = await locator.boundingBox();
  if (box === null) {
    throw new Error('element is not laid out — it has no bounding box');
  }

  return box;
}

/** The element's computed font size, e.g. `'16px'`. */
export async function fontSizeOf(locator: Locator): Promise<string> {
  return await locator.evaluate((el) => getComputedStyle(el).fontSize);
}

/** The note font size the element resolves for its text: `--md-editor-font-size` on a
 *  `[data-color-mode]` element, var-substituted. Readable before hydration, unlike the
 *  client-only preview it feeds. */
export async function noteFontVarOf(locator: Locator): Promise<string> {
  return await locator.evaluate((el) => getComputedStyle(el).getPropertyValue('--md-editor-font-size').trim());
}
