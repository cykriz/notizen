'use client';

import { ALargeSmall } from 'lucide-react';
import { ChoicePopover } from '@/components/ChoicePopover';
import { NOTE_FONT_SIZE_IDS, NOTE_FONT_SIZE_LABEL, NOTE_FONT_SIZES } from '@/lib/noteFontConstants';
import { noteFontStore, useNoteFontSize } from '@/lib/noteFontStore';

interface NoteFontSizeMenuProps {
  /** Trigger sizing from the caller: the note header passes its touch-sized icon class;
   *  the share view passes nothing and gets plain `icon-xs`, like its read-aloud button. */
  triggerClassName?: string;
}

// Shared by the note header and the public share view.
export function NoteFontSizeMenu({ triggerClassName }: NoteFontSizeMenuProps) {
  return (
    <ChoicePopover
      ids={NOTE_FONT_SIZE_IDS}
      value={useNoteFontSize()}
      onSelect={(id) => {
        noteFontStore.set(id);
      }}
      labelOf={(id) => NOTE_FONT_SIZES[id].label}
      triggerLabel={NOTE_FONT_SIZE_LABEL}
      triggerContent={<ALargeSmall />}
      triggerClassName={triggerClassName}
    />
  );
}
