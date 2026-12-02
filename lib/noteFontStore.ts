'use client';

import { useSyncExternalStore } from 'react';
import { createStoredChoiceStore } from '@/lib/storedChoiceStore';
import {
  NOTE_FONT_CLASS_BY_SIZE,
  NOTE_FONT_SIZE_DEFAULT,
  NOTE_FONT_SIZE_IDS,
  NOTE_FONT_SIZE_STORAGE_KEY,
  type NoteFontSize,
} from '@/lib/noteFontConstants';

// One per-device choice for the note page and the public share view. Lives in lib/
// because the share view must not import from app/(app)/ (lint-enforced). The step's class
// sits on <html>: NOTE_FONT_SIZE_INIT_SCRIPT puts it there before first paint, `set` swaps it.
const base = createStoredChoiceStore<NoteFontSize>(NOTE_FONT_SIZE_STORAGE_KEY, NOTE_FONT_SIZE_IDS, NOTE_FONT_SIZE_DEFAULT);

export const noteFontStore = {
  ...base,
  set(v: NoteFontSize) {
    base.set(v);
    const classes = document.documentElement.classList;
    classes.remove(...Object.values(NOTE_FONT_CLASS_BY_SIZE));
    const next = NOTE_FONT_CLASS_BY_SIZE[v];
    if (next !== undefined) {
      classes.add(next);
    }
  },
};

export function useNoteFontSize(): NoteFontSize {
  return useSyncExternalStore(noteFontStore.subscribe, noteFontStore.getSnapshot, noteFontStore.getServerSnapshot);
}
