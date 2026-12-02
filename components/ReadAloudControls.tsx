'use client';

import { useState } from 'react';
import { Volume2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Popover, PopoverArrow, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { READ_ALOUD_START_LABEL } from '@/lib/ttsConstants';
import { useReadAloud } from '@/hooks/useReadAloud';
import { ReadAloudPanel } from './ReadAloudPanel';

interface ReadAloudControlsProps {
  getContent: () => string;
  title: string;
}

// Standalone speaker button + popover (share view). The note editor reaches the
// same panel through its "…" menu instead.
export function ReadAloudControls({ getContent, title }: ReadAloudControlsProps) {
  const { supported, busy, panelProps, resetNotice } = useReadAloud(getContent, title);
  const [open, setOpen] = useState(false);

  if (!supported) {
    return null;
  }

  const handleOpenChange = (next: boolean) => {
    setOpen(next);
    if (!next) {
      resetNotice();
    }
  };

  return (
    <Popover open={open} onOpenChange={handleOpenChange}>
      <PopoverTrigger asChild>
        <Button
          size="icon-xs"
          variant="ghost"
          aria-label={READ_ALOUD_START_LABEL}
          title={READ_ALOUD_START_LABEL}
          className={cn({ 'bg-accent': open || busy })}
        >
          <Volume2 />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" sideOffset={-3} className="w-64">
        <PopoverArrow className="-translate-y-1/2" />
        <ReadAloudPanel {...panelProps} />
      </PopoverContent>
    </Popover>
  );
}
