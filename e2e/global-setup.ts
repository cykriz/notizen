import fs from 'fs/promises';
import { TEST_NOTES_ROOT } from './playwright.config';
import { startPaperlessStub } from './paperlessStub';

// The returned function is Playwright's teardown for what this setup started
// (the paperless stub); global-teardown.ts still removes the notes root.
export default async function globalSetup(): Promise<() => Promise<void>> {
  await fs.mkdir(TEST_NOTES_ROOT, { recursive: true });
  return await startPaperlessStub();
}
