import { defineConfig, devices } from '@playwright/test';
import path from 'path';
import { PAPERLESS_STUB_PORT, PAPERLESS_STUB_TOKEN } from './paperlessStub';

// Followed by the runner's PID; global-setup.ts sweeps roots whose PID is gone.
export const TEST_NOTES_ROOT_PREFIX = '.test-notes-pw-';
// Stabilize the notes-root path across Playwright processes: the runner and
// each worker all evaluate this file, but have different PIDs. Storing the
// computed path in an env var lets workers inherit the runner's value.
const testNotesRoot =
  process.env.NOTIZEN_E2E_NOTES_ROOT ??
  path.join(process.cwd(), `${TEST_NOTES_ROOT_PREFIX}${process.pid.toString()}`);
process.env.NOTIZEN_E2E_NOTES_ROOT = testNotesRoot;

export const TEST_NOTES_ROOT = testNotesRoot;
export const TEST_USER = { username: 'testuser', password: 'testpass123' };
export const TEST_PORT = 3100;
export const STORAGE_STATE = path.join(__dirname, '.auth', 'user.json');
// API-key access (lib/apiKey.ts). A locally reused dev server needs the same three
// env values, otherwise e2e/tests/api-key.spec.ts fails on the 401/404 paths.
export const TEST_API_KEY = 'e2e-api-key-0123456789-abcdefghijklmnop';
export const TEST_API_SCOPE = 'corpus';

export const IS_CI = (process.env.CI ?? '') !== '';
// Exported so global-setup.ts can recognise a server this command left behind.
export const WEB_SERVER_COMMAND = `bun run scripts/manage-users.ts add ${TEST_USER.username} ${TEST_USER.password} || true; bun --bun next build && bun --bun next start --port ${TEST_PORT.toString()}`;

export default defineConfig({
  testDir: './tests',
  fullyParallel: true,
  forbidOnly: IS_CI,
  retries: IS_CI ? 1 : 0,
  workers: 1,
  reporter: [['list'], ['html', { open: 'never', outputFolder: './playwright-report' }]],
  outputDir: './test-results',
  globalSetup: './global-setup.ts',
  globalTeardown: './global-teardown.ts',
  timeout: 60_000,

  use: {
    baseURL: `http://localhost:${TEST_PORT.toString()}`,
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
    navigationTimeout: 30_000,
    actionTimeout: 10_000,
  },

  projects: [
    {
      name: 'setup',
      testMatch: /auth\.setup\.ts/,
    },
    {
      name: 'chromium',
      use: {
        ...devices['Desktop Chrome'],
        storageState: STORAGE_STATE,
      },
      dependencies: ['setup'],
    },
    // Uncomment to test additional browsers:
    // { name: "firefox", use: { ...devices["Desktop Firefox"] } },
    // { name: "webkit", use: { ...devices["Desktop Safari"] } },
  ],

  webServer: {
    command: WEB_SERVER_COMMAND,
    url: `http://localhost:${TEST_PORT.toString()}`,
    cwd: path.join(__dirname, '..'),
    reuseExistingServer: !IS_CI,
    env: {
      ...process.env,
      NOTES_ROOT: testNotesRoot,
      NOTIZEN_API_KEY: TEST_API_KEY,
      NOTIZEN_API_USER: TEST_USER.username,
      NOTIZEN_API_TAG_SCOPE: TEST_API_SCOPE,
      // The paperless stub from global-setup (e2e/paperlessStub.ts); a reused dev
      // server needs these two as well, or e2e/tests/paperless.spec.ts fails.
      PAPERLESS_URL: `http://localhost:${PAPERLESS_STUB_PORT.toString()}`,
      PAPERLESS_TOKEN: PAPERLESS_STUB_TOKEN,
    },
    // The command includes a full `next build`, which is slower on a cold CI runner.
    timeout: IS_CI ? 240_000 : 90_000,
  },
});
