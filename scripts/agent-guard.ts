#!/usr/bin/env bun
/**
 * Tool-call guard for the two blind review subagents — a PreToolUse hook in their frontmatter.
 *
 *   agent-guard.ts readonly   review-changes: Bash may only read (the allowlist in
 *                             `agentGuardReadonly.ts` is the only statement of what "read-only"
 *                             means; the agent file points there)
 *   agent-guard.ts blind      plan-alternatives: reads only under the repo root or a scratchpad, writes
 *                             only into a scratchpad, Bash only a `tsc --noEmit` on scratchpad files
 *
 * Both rules used to be prose in the agent files; a subagent that broke them went unnoticed, and a
 * search that read the plan would silently stop being blind.
 *
 * Contract: exit 0 without output = no objection (never `allow` — the normal permission flow still
 * decides); exit 2 with the reason on stderr = deny. Fail closed: any internal error is a deny too — a
 * guard that waves calls through when it crashes guarantees nothing, and it only ever blocks a subagent's
 * tool call, never the user. The frontmatter adds `onFailure: "block"` for crashes before this code runs.
 *
 * Known limits:
 * - Frontmatter hooks fire only for that `subagent_type` and only after the workspace trust dialog; the
 *   `general-purpose` fallback of the plan gate protocol runs without them.
 * - The scratchpad is recognised by prefix (`/private/tmp/claude-<uid>/`, `$TMPDIR`), which covers every
 *   scratchpad of this user, not just the session's — the hook input does not name the session's own.
 */
import { existsSync, realpathSync } from 'node:fs';
import { basename, dirname, isAbsolute, join, resolve, sep } from 'node:path';

import { judgeReadonly } from './agentGuardReadonly';

const GUARD_MODE = { READONLY: 'readonly', BLIND: 'blind' } as const;
type GuardMode = (typeof GUARD_MODE)[keyof typeof GUARD_MODE];

export interface HookInput {
  tool_name?: string;
  tool_input?: Record<string, unknown>;
  cwd?: string;
}

export interface GuardEnv {
  repoRoot: string;
  scratchRoots: string[];
}

/** Resolves symlinks of the longest existing ancestor, so a not-yet-written file still resolves. */
function realPath(path: string): string {
  if (existsSync(path)) {
    return realpathSync(path);
  }

  const parent = dirname(path);
  return parent === path ? path : join(realPath(parent), basename(path));
}

function isUnder(path: string, roots: string[]): boolean {
  const real = realPath(resolve(path));
  return roots.some((root) => real === root || real.startsWith(root + sep));
}

const TSC_DENIED = /^--(outDir|outFile|declarationDir|build|watch|tsBuildInfoFile|generateTrace|init|incremental|composite|project)|^-[bwp]$/;
const BARE_VALUE = /^[\w.,-]+$/;

function judgeTsc(command: string, scratch: string[]): string | null {
  if (/[^\w\s./=,:-]/.test(command)) {
    return 'Bash: no shell metacharacters, quotes, ~, $ or globs';
  }

  const words = command.trim().split(/\s+/);
  const args = words[0] === 'bunx' ? words.slice(1) : words;
  if (args[0] !== 'tsc' || !args.includes('--noEmit')) {
    return 'Bash only as `tsc --noEmit <scratchpad files>` (prototype check)';
  }

  for (let i = 1; i < args.length; i++) {
    const arg = args[i];
    if (arg.startsWith('-')) {
      if (TSC_DENIED.test(arg)) {
        return `tsc ${arg} writes or runs on`;
      }

      continue;
    }

    const isFlagValue = args[i - 1].startsWith('-') && BARE_VALUE.test(arg) && !arg.includes('/');
    if (!isFlagValue && !(isAbsolute(arg) && isUnder(arg, scratch))) {
      return `tsc argument ${arg} is not a file in the scratchpad`;
    }
  }

  return null;
}

function judgePattern(pattern: unknown, readRoots: string[]): string | null {
  if (typeof pattern !== 'string') {
    return null;
  }

  if (pattern.includes('..') || pattern.includes('~')) {
    return 'glob patterns must not contain .. or ~';
  }

  if (!isAbsolute(pattern)) {
    return null;
  }

  const literal = pattern.split(/[*?[{]/)[0];
  return isUnder(literal === '' ? sep : literal, readRoots) ? null : 'glob outside the repo and the scratchpad';
}

/** Deny reason for a plan-alternatives tool call, or null. */
export function judgeBlind(input: HookInput, env: GuardEnv): string | null {
  const tool = input.tool_input ?? {};
  const readRoots = [env.repoRoot, ...env.scratchRoots];
  const pathOf = (key: string): string => {
    const value = tool[key];
    return typeof value === 'string' ? value : (input.cwd ?? env.repoRoot);
  };
  const outside = 'outside the repo and the scratchpad — plan files and session transcripts stay unread';

  const toolName = input.tool_name ?? '';
  switch (toolName) {
    case 'Read':
      return isUnder(pathOf('file_path'), readRoots) ? null : `Read ${outside}`;
    case 'Grep':
      return isUnder(pathOf('path'), readRoots) ? judgePattern(tool.glob, readRoots) : `Grep ${outside}`;
    case 'Glob':
      return isUnder(pathOf('path'), readRoots) ? judgePattern(tool.pattern, readRoots) : `Glob ${outside}`;
    case 'Write':
    case 'Edit':
      return isUnder(pathOf('file_path'), env.scratchRoots) ? null : `${toolName} only into the scratchpad`;
    case 'Bash':
      return judgeTsc(typeof tool.command === 'string' ? tool.command : '', env.scratchRoots);
    default:
      return `tool "${toolName}" is not covered by the blind guard`;
  }
}

function guardEnv(input: HookInput): GuardEnv {
  const uid = process.getuid?.() ?? 0;
  const candidates = [`/private/tmp/claude-${String(uid)}`, `/tmp/claude-${String(uid)}`, process.env.TMPDIR];
  const scratchRoots = candidates.filter((p): p is string => p !== undefined && p !== '').map((p) => realPath(p));
  const repoRoot = realPath(process.env.CLAUDE_PROJECT_DIR ?? input.cwd ?? process.cwd());
  return { repoRoot, scratchRoots };
}

function run(mode: string | undefined, raw: string): string | null {
  const input = JSON.parse(raw) as HookInput;
  if (mode === GUARD_MODE.READONLY) {
    const command = input.tool_input?.command;
    return input.tool_name !== 'Bash' ? null : judgeReadonly(typeof command === 'string' ? command : '');
  }

  if (mode === GUARD_MODE.BLIND) {
    return judgeBlind(input, guardEnv(input));
  }

  throw new Error(`unknown mode "${String(mode)}" — expected ${Object.values(GUARD_MODE).join(' or ')}`);
}

if (import.meta.main) {
  try {
    const reason = run(process.argv[2] as GuardMode | undefined, await Bun.stdin.text());
    if (reason !== null) {
      console.error(`agent-guard: ${reason}`);
      process.exit(2);
    }
  } catch (error) {
    console.error(`agent-guard failed closed: ${error instanceof Error ? error.message : String(error)}`);
    process.exit(2);
  }
}

