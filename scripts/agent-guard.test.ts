import { afterAll, describe, expect, test } from 'bun:test';

import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { type GuardEnv, type HookInput, judgeBlind } from './agent-guard';
import { judgeReadonly, splitShell } from './agentGuardReadonly';

const SCRIPT = join(import.meta.dir, 'agent-guard.ts');
const base = realpathSync(mkdtempSync(join(tmpdir(), 'agent-guard-')));
const repo = join(base, 'repo');
const scratch = join(base, 'scratch');
const home = join(base, 'home');
const plans = join(home, '.claude', 'plans');
const projects = join(home, '.claude', 'projects', 'session');
for (const dir of [repo, scratch, plans, projects]) {
  mkdirSync(dir, { recursive: true });
}
writeFileSync(join(plans, 'plan.md'), '# plan');
writeFileSync(join(projects, 'transcript.jsonl'), '{}');
symlinkSync(plans, join(repo, 'plans-link'));
symlinkSync(plans, join(scratch, 'plans-link'));

const ENV: GuardEnv = { repoRoot: repo, scratchRoots: [scratch] };
const blind = (tool_name: string, tool_input: Record<string, unknown>): string | null =>
  judgeBlind({ tool_name, tool_input, cwd: repo } satisfies HookInput, ENV);

afterAll(() => {
  rmSync(base, { recursive: true, force: true }); 
});

describe('readonly guard (review-changes)', () => {
  test.each([
    'git status --porcelain -uall',
    'git rev-parse --show-toplevel && git status --porcelain -uall',
    'git diff HEAD --stat',
    'git log --oneline -5 | head -3',
    'grep -nE "a|b > c" lib/x.ts',
    'find . -name "*.ts" -type f 2>/dev/null | wc -l',
    'ls -la app; git show HEAD:README.md 2>&1',
    "bun -e \"import { cn } from './lib/utils.ts'; console.log(cn('grid gap-2', 'flex-row'))\"",
    "bun -e \"import { cn } from '/abs/repo/lib/utils.ts'; console.log(cn('a', 'b'))\"",
    "grep -o 'x' file",
  ])('allows %s', (command) => {
    expect(judgeReadonly(command)).toBeNull();
  });

  test.each([
    ['git status && rm x', 'rm'],
    ['bun -e "require(\'fs\').writeFileSync(\'x\', \'y\')"', 'probe'],
    ['find . -name x -delete', '-delete'],
    ['find . -exec touch {} ;', '-exec'],
    ['git diff > out.txt', 'redirection'],
    ['git diff >> out.txt', 'redirection'],
    ['git diff --output=out.txt', '--output'],
    ['git diff --ext-diff', '--ext-diff'],
    ['git -c diff.external=x diff', 'global options'],
    ['git -C /elsewhere status', 'global options'],
    ['git add .', 'git only'],
    ['git status | tee out.txt', 'tee'],
    ['echo "$(touch x)"', 'substitution'],
    ['echo `touch x`', 'substitution'],
    ['cat <(touch x)', 'substitution'],
    ['sort -o out.txt in.txt', 'sort -o'],
    ['sort -uo out.txt in.txt', 'sort -o'],
    ['sort -oout.txt in.txt', 'sort -o'],
    ['uniq in.txt out.txt', 'allowlist'],
    ['git diff >&1x', 'redirection'],
    ['git diff >/dev/nullfoo', 'redirection'],
    ['GIT_EXTERNAL_DIFF=x git diff', 'allowlist'],
    ['bun run lint', 'probe'],
    ['ls\ntouch x', 'touch'],
    ['ls & touch x', 'touch'],
    ['echo "unbalanced', 'quotes'],
  ])('denies %s', (command, reason) => {
    expect(judgeReadonly(command)).toContain(reason);
  });

  test('keeps quoted separators inside one word', () => {
    expect(splitShell('grep -E "a|b;c" f && ls')).toEqual([['grep', '-E', 'a|b;c', 'f'], ['ls']]);
  });
});

describe('blind guard (plan-alternatives)', () => {
  test('reads inside the repo and the scratchpad pass', () => {
    expect(blind('Read', { file_path: join(repo, 'CLAUDE.md') })).toBeNull();
    expect(blind('Read', { file_path: join(scratch, 'proto.ts') })).toBeNull();
    expect(blind('Grep', { pattern: 'x' })).toBeNull();
    expect(blind('Glob', { pattern: '**/*.ts', path: repo })).toBeNull();
  });

  test('plan files and session transcripts are denied', () => {
    expect(blind('Read', { file_path: join(plans, 'plan.md') })).toContain('outside');
    expect(blind('Read', { file_path: join(projects, 'transcript.jsonl') })).toContain('outside');
    expect(blind('Grep', { pattern: 'x', path: plans })).toContain('outside');
  });

  test('a symlink into the plans directory is resolved and denied', () => {
    expect(blind('Read', { file_path: join(repo, 'plans-link', 'plan.md') })).toContain('outside');
    expect(blind('Glob', { pattern: '*.md', path: join(scratch, 'plans-link') })).toContain('outside');
  });

  test('globs aimed at the plans directory are denied', () => {
    expect(blind('Glob', { pattern: `${home}/.cl*/pl*/*.md` })).toContain('outside');
    expect(blind('Glob', { pattern: '../outside/.claude/plans/*.md' })).toContain('..');
    expect(blind('Glob', { pattern: '~/.claude/plans/*' })).toContain('~');
    expect(blind('Grep', { pattern: 'x', glob: '../../**/*.md' })).toContain('..');
  });

  test('writes only into the scratchpad', () => {
    expect(blind('Write', { file_path: join(scratch, 'proto.ts') })).toBeNull();
    expect(blind('Write', { file_path: join(repo, 'lib', 'x.ts') })).toContain('scratchpad');
    expect(blind('Edit', { file_path: join(repo, 'CLAUDE.md') })).toContain('scratchpad');
  });

  test('Bash only as tsc --noEmit on scratchpad files', () => {
    const proto = join(scratch, 'proto.ts');
    expect(blind('Bash', { command: `bunx tsc --noEmit --strict --target es2022 ${proto}` })).toBeNull();
    expect(blind('Bash', { command: `tsc --noEmit ${join(repo, 'lib', 'x.ts')}` })).toContain('scratchpad');
    expect(blind('Bash', { command: `tsc ${proto}` })).toContain('--noEmit');
    expect(blind('Bash', { command: `tsc --noEmit --outDir ${scratch} ${proto}` })).toContain('--outDir');
    expect(blind('Bash', { command: `tsc --noEmit --incremental ${proto}` })).toContain('--incremental');
    expect(blind('Bash', { command: 'tsc --noEmit -p tsconfig.json' })).toContain('-p');
    expect(blind('Bash', { command: `cat ${join(plans, 'plan.md')}` })).toContain('tsc');
    expect(blind('Bash', { command: `tsc --noEmit ${scratch}/*.ts` })).toContain('metacharacters');
    expect(blind('Bash', { command: 'tsc --noEmit ~/x.ts' })).toContain('metacharacters');
  });

  test('an unknown tool is denied', () => {
    expect(blind('WebFetch', { url: 'https://example.com' })).toContain('not covered');
  });
});

describe('hook process', () => {
  const runHook = (mode: string, stdin: string) =>
    Bun.spawnSync(['bun', SCRIPT, mode], { stdin: Buffer.from(stdin), stderr: 'pipe', stdout: 'pipe' });

  test('broken JSON fails closed with exit 2', () => {
    const result = runHook('readonly', '{not json');
    expect(result.exitCode).toBe(2);
    expect(result.stderr.toString()).toContain('failed closed');
  });

  test('an unknown mode fails closed', () => {
    expect(runHook('nope', '{}').exitCode).toBe(2);
  });

  test('a denied command exits 2, an allowed one exits 0 without output', () => {
    const deny = runHook('readonly', JSON.stringify({ tool_name: 'Bash', tool_input: { command: 'rm -rf x' } }));
    expect(deny.exitCode).toBe(2);
    const pass = runHook('readonly', JSON.stringify({ tool_name: 'Bash', tool_input: { command: 'git status' } }));
    expect(pass.exitCode).toBe(0);
    expect(pass.stdout.toString()).toBe('');
  });
});
