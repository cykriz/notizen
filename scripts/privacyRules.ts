/**
 * Personal-data detector for everything that gets committed.
 *
 * The repo is public, and a pushed commit cannot be taken back. This module carries the predicate and the
 * allowlist matching (entries in `privacyAllowlist.ts`); the CLI in `check-privacy.ts` decides which text to feed it (the tree, or the added lines and
 * messages of a commit range).
 *
 * A hit names its line and kind, never the matched text: CI logs are public too, so echoing the value would
 * publish exactly what the check exists to keep out.
 *
 * The maintainer's own identifiers (names, private domains) are never in the repo. They come in at run time
 * (the gitignored `.privacy-denylist`, read by `check-privacy.ts`); without them only the generic patterns
 * below apply.
 */

export const PRIVACY_KINDS = ['email', 'home-path', 'private-ip', 'token', 'private-key', 'identifier'] as const;

export type PrivacyKind = (typeof PRIVACY_KINDS)[number];

export interface PrivacyHit {
  line: number;
  kind: PrivacyKind;
  /** The matched text — for allowlist matching only; reporters must never print it. */
  match: string;
}

const OCTET = '(?:25[0-5]|2[0-4]\\d|1\\d\\d|[1-9]?\\d)';

// Each pattern needs the `g` flag: a line can carry the same kind twice, and one allowed match must not
// hide a second, unallowed one.
const PATTERNS: [PrivacyKind, RegExp][] = [
  ['email', /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/g],
  // `/Users/<name>/` stays legal: the angle bracket is the documented placeholder form.
  ['home-path', /(?:\/Users|\/home)\/[A-Za-z0-9._-]+\/|[A-Za-z]:\\Users\\[A-Za-z0-9._-]+\\/g],
  // Four octets only — "10.4.0" is a version number, not an address.
  [
    'private-ip',
    new RegExp(
      `(?<![\\d.])(?:10\\.${OCTET}|192\\.168|172\\.(?:1[6-9]|2\\d|3[01])\\.${OCTET})\\.${OCTET}\\.${OCTET}(?![\\d.]*\\d)`,
      'g',
    ),
  ],
  [
    'token',
    /\b(?:gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{30,}|sk-[A-Za-z0-9_-]{30,}|AKIA[0-9A-Z]{16}|xox[abprs]-[A-Za-z0-9-]{20,})/g,
  ],
  ['private-key', /-----BEGIN [A-Z ]*PRIVATE KEY-----/g],
];

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Word-bounded and case-insensitive: an identifier inside a longer word is a different word. */
function identifierPattern(identifiers: string[]): RegExp | null {
  const words = identifiers.map((id) => id.trim()).filter((id) => id !== '');
  if (words.length === 0) {
    return null;
  }

  return new RegExp(`(?<![\\p{L}\\p{N}_])(?:${words.map(escapeRegExp).join('|')})(?![\\p{L}\\p{N}_])`, 'giu');
}

export function scanText(text: string, identifiers: string[]): PrivacyHit[] {
  const patterns: [PrivacyKind, RegExp][] = [...PATTERNS];
  const ids = identifierPattern(identifiers);
  if (ids !== null) {
    patterns.push(['identifier', ids]);
  }

  const hits: PrivacyHit[] = [];
  text.split('\n').forEach((content, index) => {
    for (const [kind, pattern] of patterns) {
      for (const found of content.matchAll(pattern)) {
        hits.push({ line: index + 1, kind, match: found[0] });
      }
    }
  });

  return hits;
}

/** One exception; an `identifier` is scoped by path only, so its value glob can only be `*`. */
export type AllowEntry =
  | { kind: Exclude<PrivacyKind, 'identifier'>; path: string; value: string; reason: string }
  | { kind: 'identifier'; path: string; value: '*'; reason: string };

/** `*` = any run of characters (including `/`); everything else is literal. */
function wildcard(glob: string): RegExp {
  return new RegExp(`^${glob.split('*').map(escapeRegExp).join('.*')}$`, 'i');
}

export function isAllowed(path: string, hit: PrivacyHit, allowlist: readonly AllowEntry[]): boolean {
  return allowlist.some(
    (entry) =>
      entry.kind === hit.kind &&
      (entry.path === '*' || new Bun.Glob(entry.path).match(path)) &&
      wildcard(entry.value).test(hit.match),
  );
}
