'use client';

import { ALargeSmall } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ChoiceRows } from '@/components/ChoicePopover';
import { NOTE_FONT_SIZE_IDS, NOTE_FONT_SIZE_LABEL, NOTE_FONT_SIZES } from '@/lib/noteFontConstants';
import { noteFontStore, useNoteFontSize } from '@/lib/noteFontStore';

interface NoteActionsMobileRowsProps {
  onOpenFontSize: () => void;
}

/**
 * The font-size row of the "…" menu, shown below `md` where the header has no font-size button.
 * Its own file only because NoteActionsMenu.tsx is at the 200-line cap.
 */
export function NoteActionsMobileRows({ onOpenFontSize }: NoteActionsMobileRowsProps) {
  return (
    <Button variant="ghost" className="menu-row md:hidden" onClick={onOpenFontSize}>
      <ALargeSmall />
      {NOTE_FONT_SIZE_LABEL}
    </Button>
  );
}

/** The font-size sub-view; applies live, so the menu stays open. */
export function NoteFontSizeChoices() {
  return (
    <ChoiceRows
      ids={NOTE_FONT_SIZE_IDS}
      value={useNoteFontSize()}
      onSelect={(id) => {
        noteFontStore.set(id);
      }}
      labelOf={(id) => NOTE_FONT_SIZES[id].label}
    />
  );
}
