'use client';

import { useMemo } from 'react';
import { usePathname } from 'next/navigation';
import { ArrowDownWideNarrow, ArrowUpDown, ArrowUpNarrowWide } from 'lucide-react';
import { ChoicePopover } from '@/components/ChoicePopover';
import { Button } from '@/components/ui/button';
import { SidebarMenu } from '@/components/ui/sidebar';
import { NOTE_SORT_DIR_LABELS, NOTE_SORT_FIELD_IDS, NOTE_SORT_FIELDS, noteSortFieldLabel, sortNotes } from '@/lib/noteSort';
import { getNotesAtPath } from '@/lib/tagTree';
import { noteSortDirStore, noteSortFieldStore, useNoteSort } from './noteSortStore';
import { NoteListItem } from './NoteListItem';
import type { NoteSelection } from './useNoteSelection';
import type { NoteSummary } from '@/lib/types';

interface TagNoteListProps {
  notes: NoteSummary[];
  currentPath: string;
  onNavigate: () => void;
  selection: NoteSelection;
}

export function TagNoteList({ notes, currentPath, onNavigate, selection }: TagNoteListProps) {
  const pathname = usePathname();

  const { field, dir } = useNoteSort();
  const DirIcon = dir === 'asc' ? ArrowUpNarrowWide : ArrowDownWideNarrow;
  const notesAtLevel = useMemo(() => sortNotes(getNotesAtPath(notes, currentPath), field, dir), [notes, currentPath, field, dir]);
  const hasTagChildren = useMemo(() => {
    if (currentPath === '') {
      return notes.some((n) => n.tags.length > 0);
    }

    const prefix = `${currentPath}/`;
    return notes.some((n) => n.tags.some((t) => t.startsWith(prefix)));
  }, [notes, currentPath]);

  return (
    <>
      {notesAtLevel.length > 1 && (
        // Below md the buttons' hit areas reach 9px past their edges: gap and margin keep them
        // off each other and off the first note row.
        <div className="mb-3 flex items-center justify-end gap-3 px-2 md:mb-1 md:gap-1">
          <ChoicePopover
            ids={NOTE_SORT_FIELD_IDS}
            value={field}
            onSelect={(id) => {
              noteSortFieldStore.set(id);
            }}
            labelOf={(id) => NOTE_SORT_FIELDS[id].label}
            triggerLabel={noteSortFieldLabel(field)}
            triggerContent={
              <>
                <ArrowUpDown />
                {NOTE_SORT_FIELDS[field].label}
              </>
            }
            triggerSize="xs"
            closeOnSelect
            // Finger-tall below md, like the `icon-xs` button beside it — grown vertically only: the
            // trigger is wide enough, and a sideways outset would reach into that button's area.
            triggerClassName="relative text-muted-foreground after:absolute after:inset-x-0 after:-inset-y-[9px] after:content-[''] md:after:inset-0"
          />
          {/* A flip between two states, not an on/off toggle: the label names the current one. */}
          <Button
            size="icon-xs"
            variant="ghost"
            aria-label={NOTE_SORT_DIR_LABELS[dir]}
            title={NOTE_SORT_DIR_LABELS[dir]}
            className="text-muted-foreground"
            onClick={() => {
              noteSortDirStore.set(dir === 'asc' ? 'desc' : 'asc');
            }}
          >
            <DirIcon />
          </Button>
        </div>
      )}

      {notesAtLevel.length > 0 && (
        <SidebarMenu>
          {notesAtLevel.map((note) => (
            <NoteListItem
              key={note.id}
              note={note}
              isActive={pathname === `/notes/${note.id}`}
              onNavigate={onNavigate}
              draggable
              dateKey={NOTE_SORT_FIELDS[field].shownDate}
              selection={selection}
            />
          ))}
        </SidebarMenu>
      )}

      {!hasTagChildren && notesAtLevel.length === 0 && (
        <p className="px-4 py-4 text-xs text-muted-foreground text-center">Keine Notizen mit diesem Tag</p>
      )}
    </>
  );
}
