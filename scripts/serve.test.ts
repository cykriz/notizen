import { afterAll, describe, expect, test } from 'bun:test';
import { mkdtempSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import path from 'path';

// scripts/serve.ts against stub servers: a planned stop must exit 0, a crash must keep its code.
const SERVE = path.join(import.meta.dir, 'serve.ts');
const dir = mkdtempSync(path.join(tmpdir(), 'serve-'));
afterAll(() => {
  rmSync(dir, { recursive: true, force: true });
});

// The stub stays alive, prints "ready" once its own SIGTERM handler (if any) is installed.
function stub(name: string, onSigterm: string | null): string {
  const file = path.join(dir, `${name}.cjs`);
  const handler = onSigterm === null ? '' : `process.on('SIGTERM', () => { ${onSigterm} });`;
  writeFileSync(file, `${handler}\nsetInterval(() => {}, 1000);\nconsole.log('ready');\n`);
  return file;
}

async function run(cmd: string[], sigterm: boolean): Promise<number | null> {
  const child = Bun.spawn(cmd, { stdout: 'pipe' });
  const reader = child.stdout.getReader();
  let out = '';
  while (!out.includes('ready')) {
    const { value, done } = await reader.read();
    if (done) {
      break;
    }

    out += new TextDecoder().decode(value);
  }
  if (sigterm) {
    child.kill('SIGTERM');
  }

  return await child.exited;
}

describe('serve.ts', () => {
  const nextLike = stub('next-like', 'process.exit(143)');

  test('negative control: the stub alone exits 143 on SIGTERM', async () => {
    expect(await run(['bun', nextLike], true)).toBe(143);
  });

  test('maps 143 to 0 after SIGTERM', async () => {
    expect(await run(['bun', SERVE, nextLike], true)).toBe(0);
  });

  test('keeps any other code after SIGTERM', async () => {
    expect(await run(['bun', SERVE, stub('fails', 'process.exit(1)')], true)).toBe(1);
  });

  test('keeps 143 without a prior SIGTERM', async () => {
    const crash = path.join(dir, 'crash.cjs');
    writeFileSync(crash, "console.log('ready');\nprocess.exit(143);\n");
    expect(await run(['bun', SERVE, crash], false)).toBe(143);
  });

  test('exits 0 on SIGTERM before the server installed a handler', async () => {
    expect(await run(['bun', SERVE, stub('starting', null)], true)).toBe(0);
  });
});
