import { expect, test } from 'bun:test';
import path from 'path';

// One Bun version for CI and production: package.json `packageManager` is the source (CI's
// setup-bun reads it), the Dockerfile's BUN_VERSION default must match. A drift once shipped a
// runtime (1.3.9) whose Headers rejected file names the tested runtime (1.4.5) accepted.

const root = path.join(import.meta.dir, '..');
const pkg = (await Bun.file(path.join(root, 'package.json')).json()) as { packageManager: string };
const pinned = pkg.packageManager.replace(/^bun@/, '');

test('every Dockerfile stage runs the Bun pinned in package.json', async () => {
  const dockerfile = await Bun.file(path.join(root, 'Dockerfile')).text();
  const argDefault = /^ARG BUN_VERSION=(\S+)$/m.exec(dockerfile)?.[1];
  const images = [...dockerfile.matchAll(/^FROM oven\/bun:(\S+)/gm)].map((m) => m[1]);

  expect(argDefault).toBe(pinned);
  expect(images.length).toBeGreaterThan(0);
  for (const image of images) {
    expect(image).toMatch(/^\$\{BUN_VERSION\}(-slim)?$/);
  }
});

test('the test runtime is the pinned Bun in CI and at least it locally', () => {
  if (process.env.CI === 'true') {
    expect(Bun.version).toBe(pinned);
  } else {
    expect(Bun.semver.order(Bun.version, pinned)).toBeGreaterThanOrEqual(0);
  }
});
