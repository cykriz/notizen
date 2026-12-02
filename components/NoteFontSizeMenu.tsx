'use client';

import { useState } from 'react';
import { ALargeSmall } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Popover, PopoverArrow, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { NOTE_FONT_SIZE_IDS, NOTE_FONT_SIZE_LABEL, NOTE_FONT_SIZES } from '@/lib/noteFontConstants';
import { noteFontStore, useNoteFontSize } from '@/lib/noteFontStore';

interface NoteFontSizeMenuProps {
  /** Trigger sizing from the caller: the note header passes its touch-sized icon class;
   *  the share view passes nothing and gets plain `icon-xs`, like its read-aloud button. */
  triggerClassName?: string;
}

// Shared by the note header and the public share view.
export function NoteFontSizeMenu({ triggerClassName }: NoteFontSizeMenuProps) {
  const size = useNoteFontSize();
  const [open, setOpen] = useState(false);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          size="icon-xs"
          variant="ghost"
          aria-label={NOTE_FONT_SIZE_LABEL}
          title={NOTE_FONT_SIZE_LABEL}
          className={cn(triggerClassName, { 'bg-accent': open })}
        >
          <ALargeSmall />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" sideOffset={-3} className="w-48">
        <PopoverArrow className="-translate-y-1/2" />
        <div className="flex flex-col gap-1">
          {NOTE_FONT_SIZE_IDS.map((id) => (
            <Button
              key={id}
              variant="ghost"
              className={cn('menu-row', { 'bg-accent': id === size })}
              aria-pressed={id === size}
              onClick={() => {
                noteFontStore.set(id);
              }}
            >
              {NOTE_FONT_SIZES[id].label}
            </Button>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  );
}
