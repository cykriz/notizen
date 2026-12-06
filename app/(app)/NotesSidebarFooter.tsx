'use client';

import { Plus, FolderPlus, Tags, List, ListChecks, Trash2, ArrowLeft } from 'lucide-react';
import { useGlobalShortcut } from '@/hooks/useGlobalShortcut';
import { SHORTCUT } from '@/lib/globalShortcuts';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { SidebarFooter } from '@/components/ui/sidebar';
import {
  CANCEL_LABEL,
  NEW_FOLDER_LABEL,
  SELECT_NOTES_LABEL,
  SELECTED_COUNT_SUFFIX,
  TRASH_CLOSE_LABEL,
  TRASH_LABEL,
  VIEW_ALL_LABEL,
  VIEW_TAGS_LABEL,
} from '@/lib/constants';
import { AssignTagsPopover } from './AssignTagsPopover';
import { SIDEBAR_FOOTER_CREATE, SIDEBAR_FOOTER_ICON } from './sidebarIconStyles';
import { TrashOffIcon } from './TrashOffIcon';
import type { NoteSelection } from './useNoteSelection';
import { viewStore, type SidebarView } from './viewStore';

interface NotesSidebarFooterProps {
  view: SidebarView;
  handleCreate: () => void;
  onCreateFolder: () => void;
  pending: boolean;
  selection: NoteSelection;
  currentTagPath: string;
}

export function NotesSidebarFooter({
  view,
  handleCreate,
  onCreateFolder,
  pending,
  selection,
  currentTagPath,
}: NotesSidebarFooterProps) {
  // No ref dance around `pending` any more: useGlobalShortcut reads the handler through a ref of
  // its own, so this closure is always the current render's.
  useGlobalShortcut(SHORTCUT.CREATE, () => {
    // No note creation while browsing the trash.
    if (!pending && viewStore.getSnapshot() !== 'trash') {
      handleCreate();
    }
  });

  // Selection mode: hide the browse controls; show the count, the tag action and
  // a back arrow to leave.
  if (selection.selectionMode) {
    return (
      <SidebarFooter>
        <div className="flex items-center gap-1">
          <span className="min-w-0 flex-1 truncate px-1 text-xs text-muted-foreground">
            {selection.selectedIds.size} {SELECTED_COUNT_SUFFIX}
          </span>
          <AssignTagsPopover selection={selection} view={view} currentTagPath={currentTagPath} />
          <Button size="icon-xs" variant="ghost" onClick={selection.exitSelection} title={CANCEL_LABEL} className={SIDEBAR_FOOTER_ICON}>
            <ArrowLeft />
          </Button>
        </div>
      </SidebarFooter>
    );
  }

  return (
    <SidebarFooter>
      <div className="flex items-center gap-1">
        <Button
          size="sm"
          variant="ghost"
          onClick={handleCreate}
          disabled={pending || view === 'trash'}
          className={cn('flex-1 justify-start', SIDEBAR_FOOTER_CREATE)}
        >
          <Plus />
          <span className="max-lg:sr-only">Neue Notiz</span>
        </Button>
        <Button
          size="icon-xs"
          variant="ghost"
          onClick={onCreateFolder}
          disabled={pending || view === 'trash'}
          title={NEW_FOLDER_LABEL}
          className={SIDEBAR_FOOTER_ICON}
        >
          <FolderPlus />
        </Button>
        <Button
          size="icon-xs"
          variant="ghost"
          onClick={() => {
            viewStore.set(view === 'tags' ? 'all' : 'tags');
          }}
          disabled={view === 'trash'}
          title={view === 'tags' ? VIEW_ALL_LABEL : VIEW_TAGS_LABEL}
          className={SIDEBAR_FOOTER_ICON}
        >
          {view === 'tags' ? <List /> : <Tags />}
        </Button>
        <Button
          size="icon-xs"
          variant="ghost"
          className={cn('group', SIDEBAR_FOOTER_ICON)}
          onClick={() => {
            viewStore.toggleTrash();
          }}
          title={view === 'trash' ? TRASH_CLOSE_LABEL : TRASH_LABEL}
        >
          {view === 'trash' ? <TrashOffIcon /> : <Trash2 />}
        </Button>
        <Button
          size="icon-xs"
          variant="ghost"
          onClick={() => {
            if (selection.selectionMode) {
              selection.exitSelection();
            } else {
              selection.enterSelection();
            }
          }}
          disabled={view === 'trash'}
          title={SELECT_NOTES_LABEL}
          className={cn(SIDEBAR_FOOTER_ICON, { 'bg-accent': selection.selectionMode })}
        >
          <ListChecks />
        </Button>
      </div>
    </SidebarFooter>
  );
}
