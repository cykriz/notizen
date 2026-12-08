'use client';

import { useState } from 'react';
import { Volume2 } from 'lucide-react';
import { READ_ALOUD_START_LABEL } from '@/lib/ttsConstants';
import { useReadAloud } from '@/hooks/useReadAloud';
import { ReadAloudPanel } from './ReadAloudPanel';
import { MenuPopover } from './MenuPopover';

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
    <MenuPopover
      open={open}
      onOpenChange={handleOpenChange}
      triggerLabel={READ_ALOUD_START_LABEL}
      triggerContent={<Volume2 />}
      active={busy}
      contentClassName="w-64"
    >
      <ReadAloudPanel {...panelProps} />
    </MenuPopover>
  );
}
