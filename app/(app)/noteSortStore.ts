'use client';

import { useSyncExternalStore } from 'react';
import { createStoredChoiceStore } from '@/lib/storedChoiceStore';
import {
  NOTE_SORT_DIR_DEFAULT,
  NOTE_SORT_DIR_STORAGE_KEY,
  NOTE_SORT_DIRS,
  NOTE_SORT_FIELD_DEFAULT,
  NOTE_SORT_FIELD_IDS,
  NOTE_SORT_FIELD_STORAGE_KEY,
  type NoteSortDir,
  type NoteSortField,
} from '@/lib/noteSort';

// Per-device choices for every tag folder; a stale stored value falls back to its default
// independently, and the defaults together are the server listing's order.
export const noteSortFieldStore = createStoredChoiceStore<NoteSortField>(
  NOTE_SORT_FIELD_STORAGE_KEY,
  NOTE_SORT_FIELD_IDS,
  NOTE_SORT_FIELD_DEFAULT,
);
export const noteSortDirStore = createStoredChoiceStore<NoteSortDir>(NOTE_SORT_DIR_STORAGE_KEY, NOTE_SORT_DIRS, NOTE_SORT_DIR_DEFAULT);

export function useNoteSort(): { field: NoteSortField; dir: NoteSortDir } {
  const field = useSyncExternalStore(noteSortFieldStore.subscribe, noteSortFieldStore.getSnapshot, noteSortFieldStore.getServerSnapshot);
  const dir = useSyncExternalStore(noteSortDirStore.subscribe, noteSortDirStore.getSnapshot, noteSortDirStore.getServerSnapshot);
  return { field, dir };
}
