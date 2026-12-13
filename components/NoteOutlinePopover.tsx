'use client';

import { useState } from 'react';
import { List } from 'lucide-react';
import { MenuPopover } from '@/components/MenuPopover';
import { NoteOutline } from '@/components/NoteOutline';
import { OUTLINE_LABEL } from '@/lib/noteHeaderConstants';

interface NoteOutlinePopoverProps {
  getContent: () => string;
  onHeadingClick: (line: number) => void;
  triggerClassName?: string;
}

/** The outline as a popover, for layouts without the outline side panel (phones). */
export function NoteOutlinePopover({ getContent, onHeadingClick, triggerClassName }: NoteOutlinePopoverProps) {
  const [open, setOpen] = useState(false);

  return (
    <MenuPopover
      open={open}
      onOpenChange={setOpen}
      triggerLabel={OUTLINE_LABEL}
      triggerContent={<List />}
      triggerClassName={triggerClassName}
      contentClassName="w-72 p-0"
      // The jump focuses the editor; without this Radix would hand focus back to the trigger.
      onCloseAutoFocus={(e) => {
        e.preventDefault();
      }}
    >
      {/* Mounted only while open, so the headings are scanned from the live content on demand. */}
      <NoteOutline
        content={getContent()}
        // The nav scrolls itself; the panel (with its arrow) must not clip.
        className="h-auto max-h-[60dvh]"
        onHeadingClick={(line) => {
          setOpen(false);
          onHeadingClick(line);
        }}
      />
    </MenuPopover>
  );
}
