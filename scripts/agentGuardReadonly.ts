/**
 * The read-only rule for the review-changes subagent — the only statement of which Bash commands it may
 * run (`.claude/agents/review-changes.md` § 2 points here). Driven by `agent-guard.ts readonly`.
 *
 * The command is split quote-aware into segments at `&&`, `||`, `|`, `;`, `&` and newlines; every segment's
 * head must be on the allowlist. Command substitution (`$(…)`, backticks, `<(…)`) is refused outright —
 * it would run a command no head check ever sees — and so is every output redirection except the
 * harmless `2>&1` and `>/dev/null` forms.
 */

const DENY_SUBSTITUTION = 'no command substitution ($(…), backticks, <(…), >(…))';
const DENY_REDIRECT = 'no output redirection (only 2>&1 and >/dev/null)';
const HARMLESS_REDIRECT = /^>\s*(&[12]|\/dev\/null)(?=\s|$|[;&|])/;

/** Splits a command into word lists per segment, or returns a deny reason. */
export function splitShell(command: string): string[][] | string {
  const segments: string[][] = [[]];
  let word = '';
  let quote: '' | "'" | '"' = '';
  const endWord = (): void => {
    if (word !== '') {
      segments[segments.length - 1].push(word);
    }

    word = '';
  };

  for (let i = 0; i < command.length; i++) {
    const c = command[i];
    const rest = command.slice(i);

    if (quote === "'") {
      if (c === "'") {
        quote = '';
      } else {
        word += c;
      }

      continue;
    }

    if (c === '\\') {
      word += command[i + 1] ?? '';
      i++;
      continue;
    }

    if (c === '`' || rest.startsWith('$(')) {
      return DENY_SUBSTITUTION;
    }

    if (quote === '"') {
      if (c === '"') {
        quote = '';
      } else {
        word += c;
      }

      continue;
    }

    if (c === "'" || c === '"') {
      quote = c;
      continue;
    }

    if (rest.startsWith('<(') || rest.startsWith('>(')) {
      return DENY_SUBSTITUTION;
    }

    if (c === '>' || rest.startsWith('&>')) {
      const target = rest.startsWith('&>') ? rest.slice(1) : rest;
      const match = HARMLESS_REDIRECT.exec(target);
      if (match === null) {
        return DENY_REDIRECT;
      }

      if (/^\d$/.test(word)) {
        word = ''; // the fd of `2>&1` is part of the redirection, not an argument
      }

      endWord();
      i += match[0].length - 1 + (target === rest ? 0 : 1);
      continue;
    }

    if (c === ';' || c === '|' || c === '&' || c === '\n') {
      endWord();
      segments.push([]);
      if ((c === '|' || c === '&') && command[i + 1] === c) {
        i++;
      }

      continue;
    }

    if (/\s/.test(c)) {
      endWord();
      continue;
    }

    word += c;
  }

  if (quote !== '') {
    return 'unbalanced quotes';
  }

  endWord();
  return segments;
}

const GIT_READ_SUBCOMMANDS = new Set(['status', 'diff', 'log', 'show', 'ls-files', 'rev-parse']);
const GIT_DENIED_OPTIONS = /^--(ext-diff|output|textconv)/;
const FIND_DENIED = new Set(['-exec', '-execdir', '-ok', '-okdir', '-delete', '-fprint', '-fprint0', '-fprintf', '-fls']);
const PLAIN_READERS = new Set(['grep', 'ls', 'wc', 'head', 'tail', 'cat', 'echo', 'pwd', 'cd', 'true']);
/** The override probe of `.claude/review/checks.md` § "Style & Conventions", and nothing else. */
const CN_PROBE = /^import \{ cn \} from '[^'\s;]*lib\/utils(\.ts)?'; ?console\.log\(cn\('[^'\\]*'(, ?'[^'\\]*')*\)\);?$/;

function judgeSegment(words: string[]): string | null {
  const [head, ...args] = words;

  if (head === 'git') {
    if (!GIT_READ_SUBCOMMANDS.has(args[0] ?? '')) {
      return `git only as ${[...GIT_READ_SUBCOMMANDS].join('/')} (no global options such as -c/-C before it)`;
    }

    const denied = args.find((a) => GIT_DENIED_OPTIONS.test(a));
    return denied === undefined ? null : `git option ${denied} runs or writes something`;
  }

  if (head === 'find') {
    const denied = args.find((a) => FIND_DENIED.has(a));
    return denied === undefined ? null : `find ${denied} executes or writes`;
  }

  if (head === 'sort') {
    // `-o` also hides in clusters (`-uo f`, `-ofile`).
    const writes = args.some((a) => /^-[^-]*o/.test(a) || a.startsWith('--output'));

    return writes ? 'sort -o writes a file' : null;
  }

  if (head === 'bun') {
    return args.length === 2 && args[0] === '-e' && CN_PROBE.test(args[1])
      ? null
      : 'bun only as the cn override probe of checks.md § "Style & Conventions"';
  }

  return PLAIN_READERS.has(head) ? null : `"${head}" is not on the read-only allowlist`;
}

/** Deny reason for a review-changes Bash command, or null. */
export function judgeReadonly(command: string): string | null {
  const parsed = splitShell(command);
  if (typeof parsed === 'string') {
    return parsed;
  }

  for (const segment of parsed) {
    const reason = segment.length === 0 ? null : judgeSegment(segment);
    if (reason !== null) {
      return reason;
    }
  }

  return null;
}
