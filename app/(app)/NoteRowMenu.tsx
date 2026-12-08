'use client';

import { useState, useTransition } from 'react';
import { Loader2, MoreHorizontal, Pin, PinOff, Trash2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { MenuPopover } from '@/components/MenuPopover';
import { useClientMounted } from '@/hooks/useClientMounted';
import { useData } from './dataContext';
import { DeleteNoteDialog } from './DeleteNoteDialog';
import { SIDEBAR_ROW_ACTION } from './sidebarIconStyles';
import type { NoteSummary } from '@/lib/types';
import { NOTE_ROW_MENU_LABEL } from '@/lib/noteRowConstants';

interface NoteRowMenuProps {
  note: NoteSummary;
  className?: string;
}

/** A note row's single "…" trigger: pin/unpin and move to trash, through the shared menu shell. */
export function NoteRowMenu({ note, className }: NoteRowMenuProps) {
  const { updateNote } = useData();
  const [open, setOpen] = useState(false);
  const [pinning, startPinning] = useTransition();
  const [deleteOpen, setDeleteOpen] = useState(false);
  const mounted = useClientMounted();

  if (!mounted) {
    // Kept from the former pin/delete buttons: a disabled stand-in until hydration, same width.
    return (
      <Button variant="ghost" size="icon-xs" disabled aria-label={NOTE_ROW_MENU_LABEL} className={cn(SIDEBAR_ROW_ACTION, className)}>
        <MoreHorizontal />
      </Button>
    );
  }

  const handleTogglePin = () => {
    setOpen(false);
    startPinning(async () => {
      try {
        await updateNote(note.id, { pinned: !note.pinned });
      } catch {
        // Network error — retried on the next sync
      }
    });
  };

  const handleDelete = () => {
    setOpen(false);
    setDeleteOpen(true);
  };

  return (
    <>
      <MenuPopover
        open={open}
        onOpenChange={setOpen}
        triggerLabel={NOTE_ROW_MENU_LABEL}
        triggerContent={pinning ? <Loader2 className="animate-spin" /> : <MoreHorizontal />}
        triggerClassName={cn(SIDEBAR_ROW_ACTION, className)}
        active={pinning}
        contentClassName="w-56"
      >
        <div className="flex flex-col gap-1">
          <Button variant="ghost" className="menu-row" onClick={handleTogglePin} disabled={pinning}>
            {note.pinned ? <PinOff /> : <Pin />}
            {note.pinned ? 'Notiz lösen' : 'Notiz anheften'}
          </Button>
          <Button variant="ghost" className="menu-row" onClick={handleDelete}>
            <Trash2 />
            Notiz löschen
          </Button>
        </div>
      </MenuPopover>
      <DeleteNoteDialog noteId={note.id} noteTitle={note.title} open={deleteOpen} onOpenChange={setDeleteOpen} />
    </>
  );
}
