'use client';

import { memo, useTransition, useSyncExternalStore, useState } from 'react';
import Link from 'next/link';
import { Paperclip, Pin, Trash2, Loader2 } from 'lucide-react';
import { cn, formatDate } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { SidebarMenuItem, SidebarMenuButton, SidebarMenuBadge } from '@/components/ui/sidebar';
import { useData } from './dataContext';
import { DeleteNoteDialog } from './DeleteNoteDialog';
import { SIDEBAR_ROW_ACTION, SIDEBAR_ROW_ICON } from './sidebarIconStyles';
import { LinkLoadingReporter } from './LinkLoadingReporter';
import { NOTE_DRAG_MIME, NOTE_IDS_DRAG_MIME } from '@/lib/constants';
import type { NoteSelection } from './useNoteSelection';
import type { NoteSummary } from '@/lib/types';
import type { NoteDateKey } from '@/lib/noteSort';

// eslint-disable-next-line @typescript-eslint/no-empty-function
const noop = () => {};
const emptySubscribe = () => noop;

interface NoteListItemProps {
  note: NoteSummary;
  isActive: boolean;
  onNavigate: () => void;
  showDate?: boolean;
  /** Which date the row shows; the tag-folder list follows its sort field. */
  dateKey?: NoteDateKey;
  draggable?: boolean;
  selection?: NoteSelection;
}

export const NoteListItem = memo(function NoteListItem({
  note,
  isActive,
  onNavigate,
  showDate = true,
  dateKey = 'updatedAt',
  draggable = false,
  selection,
}: NoteListItemProps) {
  const { updateNote } = useData();
  const [pinning, startPinning] = useTransition();
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const mounted = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false,
  );

  const selectionMode = selection?.selectionMode ?? false;
  const selected = selection?.selectedIds.has(note.id) ?? false;

  const handleTogglePin = (e: React.MouseEvent) => {
    e.stopPropagation();
    e.preventDefault();
    startPinning(async () => {
      try {
        await updateNote(note.id, { pinned: !note.pinned });
      } catch {
        // Network error — retried on the next sync
      }
    });
  };

  const handleDragStart = (e: React.DragEvent) => {
    // Always set the single-id MIME so the folder dragover gate (types.includes)
    // stays valid; add the multi-id payload only when dragging a selected note.
    e.dataTransfer.setData(NOTE_DRAG_MIME, note.id);
    if (selectionMode && selected && selection) {
      e.dataTransfer.setData(NOTE_IDS_DRAG_MIME, JSON.stringify([...selection.selectedIds]));
    }

    e.dataTransfer.effectAllowed = 'move';
    setIsDragging(true);
  };

  const handleLinkClick = (e: React.MouseEvent) => {
    if (selectionMode) {
      e.preventDefault();
      selection?.toggleSelected(note.id);
      return;
    }

    onNavigate();
  };

  const handleDragEnd = () => {
    setIsDragging(false);
  };

  return (
    <SidebarMenuItem className={cn({ 'opacity-50': isDragging })}>
      {selectionMode && (
        <Checkbox
          checked={selected}
          onCheckedChange={() => selection?.toggleSelected(note.id)}
          aria-label="Notiz auswählen"
          className="absolute left-2 top-1/2 z-10 -translate-y-1/2"
        />
      )}
      <SidebarMenuButton
        asChild
        isActive={isActive}
        className={cn('h-auto py-2 pr-30 lg:pr-2', { 'pl-9': selectionMode })}
      >
        <Link
          href={`/notes/${note.id}`}
          onClick={handleLinkClick}
          draggable={draggable}
          onDragStart={draggable ? handleDragStart : undefined}
          onDragEnd={draggable ? handleDragEnd : undefined}
        >
          <LinkLoadingReporter />
          <div className="flex min-w-0 flex-col gap-0.5 leading-tight">
            <span className="truncate font-medium">{note.title}</span>
            {showDate && <span className="text-xs text-sidebar-foreground/60">{formatDate(note[dateKey])}</span>}
          </div>
        </Link>
      </SidebarMenuButton>

      {note.attachmentCount > 0 && (
        <SidebarMenuBadge className={cn('hidden lg:flex lg:group-hover/menu-item:hidden', SIDEBAR_ROW_ICON)}>
          <Paperclip />
          {note.attachmentCount}
        </SidebarMenuBadge>
      )}

      {!selectionMode && (
        <div
          className={cn(
            'absolute right-1 top-1/2 -translate-y-1/2 flex items-center gap-1',
            'lg:opacity-0 lg:group-hover/menu-item:opacity-100 lg:group-focus-within/menu-item:opacity-100',
            'transition-opacity',
          )}
        >
          {note.attachmentCount > 0 && (
            <span className={cn('lg:hidden flex items-center gap-0.5 text-xs text-sidebar-foreground/60 mr-0.5', SIDEBAR_ROW_ICON)}>
              <Paperclip />
              {note.attachmentCount}
            </span>
          )}
          <Button
            variant="ghost"
            size="icon-xs"
            onClick={handleTogglePin}
            disabled={pinning}
            aria-label={note.pinned ? 'Notiz lösen' : 'Notiz anheften'}
            className={cn(SIDEBAR_ROW_ACTION, { 'bg-accent': note.pinned })}
          >
            {pinning ? <Loader2 className="animate-spin" /> : <Pin />}
          </Button>

          {mounted ? (
            <>
              <Button
                variant="ghost"
                size="icon-xs"
                aria-label="Notiz löschen"
                className={SIDEBAR_ROW_ACTION}
                onClick={() => {
                  setDeleteOpen(true);
                }}
              >
                <Trash2 />
              </Button>
              <DeleteNoteDialog noteId={note.id} noteTitle={note.title} open={deleteOpen} onOpenChange={setDeleteOpen} />
            </>
          ) : (
            <Button variant="ghost" size="icon-xs" disabled aria-label="Notiz löschen" className={SIDEBAR_ROW_ACTION}>
              <Trash2 />
            </Button>
          )}
        </div>
      )}
    </SidebarMenuItem>
  );
});
