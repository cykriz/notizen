/**
 * Reasoned exceptions to `check-privacy.ts`. `path` is a glob (`*` = anywhere; `COMMIT_MSG` is a commit
 * message), `value` a glob over the matched text (`*` = any characters) naming a generic shape, never a
 * real value. An `identifier` entry may only use `*` — the type enforces it — so this list can never
 * spell out what the local denylist protects.
 */
import type { AllowEntry } from './privacyRules';

export const PRIVACY_ALLOWLIST: readonly AllowEntry[] = [
  {
    kind: 'home-path',
    path: '*',
    value: '/Users/x/',
    reason: 'single-letter placeholder user used in fixtures and docs, no real account',
  },
  {
    kind: 'home-path',
    path: '*',
    value: '/home/user/',
    reason: 'conventional placeholder home directory, no real account',
  },
  {
    kind: 'identifier',
    path: 'LICENSE',
    value: '*',
    reason: 'the copyright line names the holder by design (maintainer decision)',
  },
  {
    kind: 'email',
    path: '*',
    value: '*@users.noreply.github.com',
    reason: 'GitHub\'s own anonymised commit address, designed to be public',
  },
];
