'use client';

import { useSyncExternalStore } from 'react';
import { createStoredChoiceStore } from '@/lib/storedChoiceStore';
import {
  NOTE_FONT_SIZE_DEFAULT,
  NOTE_FONT_SIZE_IDS,
  NOTE_FONT_SIZE_STORAGE_KEY,
  type NoteFontSize,
} from '@/lib/noteFontConstants';

// Shared between the header menu (writer) and NotePageClient (applies the class),
// which sit on opposite sides of NoteEditor — a store avoids drilling through it.
export const noteFontStore = createStoredChoiceStore<NoteFontSize>(
  NOTE_FONT_SIZE_STORAGE_KEY,
  NOTE_FONT_SIZE_IDS,
  NOTE_FONT_SIZE_DEFAULT,
);

export function useNoteFontSize(): NoteFontSize {
  return useSyncExternalStore(noteFontStore.subscribe, noteFontStore.getSnapshot, noteFontStore.getServerSnapshot);
}
