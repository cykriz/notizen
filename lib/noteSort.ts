import type { NoteSummary } from './types';
import { byUpdatedAtDesc } from './utils';

type NoteCompare = (a: NoteSummary, b: NoteSummary) => number;
export type NoteDateKey = 'updatedAt' | 'createdAt';

// German collation: umlauts sort with their base letter, case is ignored and digit runs
// compare as numbers ("Notiz 2" before "Notiz 10"). One instance, reused by every compare.
const titleCollator = new Intl.Collator('de', { numeric: true, sensitivity: 'base' });

const time = (iso: string): number => new Date(iso).getTime();

/**
 * What the tag-folder note list can be sorted by, each with its ascending comparator (the
 * direction is a separate choice and flips it) and the date the rows show while it is active, so
 * the visible dates follow the order. One object, so a field cannot exist without its comparator
 * (the compiler checks the shape), and the id type and the persisted-value allowlist are derived
 * from it.
 */
export const NOTE_SORT_FIELDS = {
  updated: { label: 'Geändert', asc: (a, b) => byUpdatedAtDesc(b, a), shownDate: 'updatedAt' },
  created: { label: 'Erstellt', asc: (a, b) => time(a.createdAt) - time(b.createdAt), shownDate: 'createdAt' },
  title: { label: 'Name', asc: (a, b) => titleCollator.compare(a.title, b.title), shownDate: 'updatedAt' },
} as const satisfies Record<string, { label: string; asc: NoteCompare; shownDate: NoteDateKey }>;

export type NoteSortField = keyof typeof NOTE_SORT_FIELDS;
export const NOTE_SORT_FIELD_IDS = Object.keys(NOTE_SORT_FIELDS) as NoteSortField[];

export const NOTE_SORT_DIRS = ['desc', 'asc'] as const;
export type NoteSortDir = (typeof NOTE_SORT_DIRS)[number];

// Labels name the current state; the direction button carries it as its accessible name.
export const NOTE_SORT_DIR_LABELS: Record<NoteSortDir, string> = { desc: 'Absteigend', asc: 'Aufsteigend' };

// The defaults reproduce the server listing (lib/fsNotes.ts › byUpdatedAtDesc). The client list
// is not reliably in that order (offline edits update in place), so the default sorts too.
export const NOTE_SORT_FIELD_DEFAULT: NoteSortField = 'updated';
export const NOTE_SORT_DIR_DEFAULT: NoteSortDir = 'desc';

export const NOTE_SORT_FIELD_STORAGE_KEY = 'notes-tag-folder-sort-field';
export const NOTE_SORT_DIR_STORAGE_KEY = 'notes-tag-folder-sort-dir';
export const noteSortFieldLabel = (field: NoteSortField): string => `Sortieren nach: ${NOTE_SORT_FIELDS[field].label}`;

export function sortNotes(notes: readonly NoteSummary[], field: NoteSortField, dir: NoteSortDir): NoteSummary[] {
  const { asc } = NOTE_SORT_FIELDS[field];
  return [...notes].sort((a, b) => {
    const primary = dir === 'asc' ? asc(a, b) : asc(b, a);
    // Equal keys fall back to newest-changed first, so the order never depends on the input order.
    return primary !== 0 ? primary : byUpdatedAtDesc(a, b);
  });
}
