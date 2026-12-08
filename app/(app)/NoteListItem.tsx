'use client';

import { memo, useState } from 'react';
import Link from 'next/link';
import { Paperclip } from 'lucide-react';
import { cn, formatDate } from '@/lib/utils';
import { Checkbox } from '@/components/ui/checkbox';
import { SidebarMenuItem, SidebarMenuButton, SidebarMenuBadge } from '@/components/ui/sidebar';
import { NoteRowMenu } from './NoteRowMenu';
import { SIDEBAR_ROW_ICON } from './sidebarIconStyles';
import { LinkLoadingReporter } from './LinkLoadingReporter';
import { NOTE_DRAG_MIME, NOTE_IDS_DRAG_MIME } from '@/lib/constants';
import type { NoteSelection } from './useNoteSelection';
import type { NoteSummary } from '@/lib/types';
import type { NoteDateKey } from '@/lib/noteSort';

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
  const [isDragging, setIsDragging] = useState(false);

  const selectionMode = selection?.selectionMode ?? false;
  const selected = selection?.selectedIds.has(note.id) ?? false;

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
    // Flex row, not absolute controls: the title ends exactly where the visible controls begin.
    // The highlight sits on the li so it spans the controls too; the button's own is cleared.
    <SidebarMenuItem
      className={cn(
        'flex items-center gap-1 rounded-md hover:bg-sidebar-accent has-data-[active=true]:bg-sidebar-accent',
        { 'opacity-50': isDragging },
      )}
    >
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
        // `flex-1` overrides the wrapper's `w-full` in effect (basis 0); the highlight is the li's.
        className={cn(
          'h-auto min-w-0 flex-1 py-2 hover:bg-transparent active:bg-transparent data-[active=true]:bg-transparent',
          { 'pl-9': selectionMode },
        )}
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

      {/* Below lg count and trigger side by side; from lg they share one grid cell, the count at
          rest and the trigger on hover, focus or while its menu is open. */}
      {!selectionMode && (
        <div className="flex shrink-0 items-center gap-1 pr-1 lg:grid lg:justify-items-end">
          {note.attachmentCount > 0 && (
            <SidebarMenuBadge
              className={cn(
                // `static` beats the wrapper's `absolute`, leaving its `right-1`/`top-*` inert; outside the
                // link, its `peer-*` accent colours no longer match, so the row group supplies them.
                'static gap-0.5 text-sidebar-foreground/60 lg:[grid-area:1/1]',
                'group-has-data-[active=true]/menu-item:text-sidebar-accent-foreground',
                'lg:group-hover/menu-item:invisible lg:group-focus-within/menu-item:invisible',
                'lg:group-has-data-[state=open]/menu-item:invisible',
                SIDEBAR_ROW_ICON,
              )}
            >
              <Paperclip />
              {note.attachmentCount}
            </SidebarMenuBadge>
          )}
          <NoteRowMenu
            note={note}
            className={cn(
              'transition-opacity lg:[grid-area:1/1] lg:opacity-0',
              'lg:group-hover/menu-item:opacity-100 lg:group-focus-within/menu-item:opacity-100',
              'lg:data-[state=open]:opacity-100',
            )}
          />
        </div>
      )}
    </SidebarMenuItem>
  );
});
