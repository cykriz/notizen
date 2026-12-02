'use client';

import { useSyncExternalStore } from 'react';
import { createStoredChoiceStore } from '@/lib/storedChoiceStore';
import {
  NOTE_FONT_SIZE_DEFAULT,
  NOTE_FONT_SIZE_IDS,
  NOTE_FONT_SIZE_STORAGE_KEY,
  NOTE_FONT_SIZES,
  type NoteFontSize,
} from '@/lib/noteFontConstants';

// One per-device choice for the note page and the public share view. Lives in lib/
// because the share view must not import from app/(app)/ (lint-enforced). In the app,
// the header menu (writer) and NotePageClient (applies the class) sit on opposite sides
// of NoteEditor — a store avoids drilling through it.
export const noteFontStore = createStoredChoiceStore<NoteFontSize>(
  NOTE_FONT_SIZE_STORAGE_KEY,
  NOTE_FONT_SIZE_IDS,
  NOTE_FONT_SIZE_DEFAULT,
);

export function useNoteFontSize(): NoteFontSize {
  return useSyncExternalStore(noteFontStore.subscribe, noteFontStore.getSnapshot, noteFontStore.getServerSnapshot);
}

/** The class setting --note-font-size; goes on the `[data-color-mode]` element or an ancestor. */
export function useNoteFontClassName(): string {
  return NOTE_FONT_SIZES[useNoteFontSize()].className;
}
