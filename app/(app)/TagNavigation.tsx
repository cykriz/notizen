'use client';

import {
  SidebarMenu,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarSeparator,
} from '@/components/ui/sidebar';
import { FAILED_SYNC_TAG, NOTE_DRAG_MIME, NOTE_IDS_DRAG_MIME, pathHasReservedSegment } from '@/lib/constants';
import { isScopeNode } from '@/lib/apiScope';
import type { TagNode } from '@/lib/tagTree';
import type { NoteSummary } from '@/lib/types';
import { cn } from '@/lib/utils';
import { useEffect, useState } from 'react';
import { FailedSyncDialog } from './FailedSyncDialog';
import { TagBreadcrumb } from './TagBreadcrumb';
import type { FolderDropTarget } from './TagParentButton';
import { TagFolderIcon } from './TagFolderIcon';
import { DROP_TARGET_ACTIVE, SIDEBAR_LIST_ICON } from './sidebarIconStyles';
import { useBatchTags } from './useBatchTags';

interface TagNavigationProps {
  notes: NoteSummary[];
  // The folders at currentPath. Derived in AppSidebar, because whether this panel
  // renders at all also decides whether the block above it draws a separator —
  // one predicate, one place.
  childNodes: TagNode[];
  // Highlighted as the folder AI-written notes land in; '' = none.
  apiTagScope: string;
  currentPath: string;
  setCurrentPath: (path: string) => void;
  onFolderDeleted: () => void;
  exitSelection?: () => void;
}

export function TagNavigation({ notes, childNodes, apiTagScope, currentPath, setCurrentPath, onFolderDeleted, exitSelection }: TagNavigationProps) {
  const { applyFolderTag } = useBatchTags();
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [failedSyncOpen, setFailedSyncOpen] = useState(false);
  const [dragOverPath, setDragOverPath] = useState<string | null>(null);
  const isFailedSyncTag = currentPath === FAILED_SYNC_TAG;

  // Auto-pop when the synthetic sync-fehler folder vanishes via a background
  // retry that cleared the last failed entry. The dialog flow already calls
  // setCurrentPath('') from onEmptied, so this only fires for the silent path.
  useEffect(() => {
    if (isFailedSyncTag && !notes.some((n) => n.tags.includes(FAILED_SYNC_TAG))) {
      setCurrentPath('');
    }
  }, [isFailedSyncTag, notes, setCurrentPath]);

  const handleDragOverFolder = (e: React.DragEvent, path: string) => {
    if (!e.dataTransfer.types.includes(NOTE_DRAG_MIME) || pathHasReservedSegment(path)) {
      // Non-droppable target (wrong payload or reserved folder) — drop any
      // highlight left over from a previously-hovered valid folder.
      setDragOverPath(null);
      return;
    }

    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    setDragOverPath(path);
  };

  const handleContainerDragLeave = (e: React.DragEvent) => {
    // dragleave bubbles — ignore moves between children, only clear on actual exit
    if (e.relatedTarget instanceof Node && e.currentTarget.contains(e.relatedTarget)) {
      return;
    }

    setDragOverPath(null);
  };

  const handleDropOnFolder = (e: React.DragEvent, target: string) => {
    e.preventDefault();
    setDragOverPath(null);
    const multi = e.dataTransfer.getData(NOTE_IDS_DRAG_MIME);
    const ids = multi !== '' ? (JSON.parse(multi) as string[]) : [e.dataTransfer.getData(NOTE_DRAG_MIME)];
    // Root is no tag: a drop there only drops the source folder tag.
    applyFolderTag(ids, currentPath, target === '' ? [] : [target]);
    if (multi !== '') {
      // Only leave selection mode after a real batch drop — dragging a single
      // unselected note in selection mode keeps the in-progress selection.
      exitSelection?.();
    }
  };

  // The back button takes a note one level up. Not in sync-fehler: its notes carry no real
  // folder tag to replace.
  const parentDrop: FolderDropTarget | undefined = isFailedSyncTag
    ? undefined
    : { onDragOver: handleDragOverFolder, onDrop: handleDropOnFolder, dragOverPath };

  // Kept outside every conditional below. onEmptied resets the path AND the last
  // sync-fehler folder disappears in the same commit, so both the breadcrumb
  // branch and the "nothing to navigate" early return would tear the dialog down
  // the instant the list empties — no close animation, and the user never sees
  // the "all transferred" state the dialog deliberately stays open to show.
  const failedSyncDialog = (
    <FailedSyncDialog
      open={failedSyncOpen}
      onOpenChange={setFailedSyncOpen}
      onEmptied={() => {
        setCurrentPath('');
      }}
    />
  );

  if (childNodes.length === 0 && currentPath === '') {
    return failedSyncDialog;
  }

  return (
    // A surface of its own for the navigation part: that is the boundary that counts —
    // container against note. `bg-background` instead of `bg-sidebar-accent`, because the
    // latter is exactly the rows' hover tone and would swallow the hover; this way the
    // hover contrast grows instead, because the rows start from a more distant surface.
    //
    // The ring carries the boundary in the light theme, where the fill alone is not enough:
    // --background 1.0 against --sidebar 0.985 is 1.5% lightness. `ring` instead of
    // `border`, because a ring costs no box width — the breadcrumb row below it depends on
    // every pixel to show deep paths untruncated.
    //
    // Block flow, not a flex column: at the height cap a flex column shrinks the breadcrumb
    // row (its overflow-hidden zeroes the flex min-height) instead of scrolling the box.
    <div
      className="max-h-[calc(0.5*var(--app-h))] space-y-1 overflow-y-auto rounded-lg bg-background p-1 ring-1 ring-sidebar-border"
      onDragLeave={handleContainerDragLeave}
    >
      {currentPath !== '' && (
        <>
          <TagBreadcrumb
            currentPath={currentPath}
            setCurrentPath={setCurrentPath}
            isFailedSyncTag={isFailedSyncTag}
            onOpenFailedSync={() => {
              setFailedSyncOpen(true);
            }}
            onFolderDeleted={onFolderDeleted}
            parentDrop={parentDrop}
            deleteOpen={deleteOpen}
            setDeleteOpen={setDeleteOpen}
          />
          {/* Sets the current folder (header) apart from the folders nested in it. */}
          {childNodes.length > 0 && <SidebarSeparator />}
        </>
      )}

      {childNodes.length > 0 && (
        <SidebarMenu>
          {childNodes.map((node, index) => {
            const isScope = isScopeNode(node, apiTagScope);
            return (
              <SidebarMenuItem key={node.fullPath}>
                <SidebarMenuButton
                  onClick={() => {
                    setCurrentPath(node.fullPath);
                  }}
                  onDragOver={(e) => {
                    handleDragOverFolder(e, node.fullPath);
                  }}
                  onDrop={(e) => {
                    handleDropOnFolder(e, node.fullPath);
                  }}
                  className={cn('h-auto', SIDEBAR_LIST_ICON, {
                    // Scope color on label and TagFolderIcon (its own text-primary loses to the
                    // descendant selector), and kept on hover.
                    'font-medium text-scope-tag hover:text-scope-tag [&_svg]:text-scope-tag': isScope,
                    [DROP_TARGET_ACTIVE]: dragOverPath === node.fullPath,
                  })}
                >
                  <TagFolderIcon />
                  <span className="truncate">{node.segment}</span>
                  {isScope && <span className="sr-only">KI-Ordner</span>}
                </SidebarMenuButton>
                <SidebarMenuBadge>{node.noteCount}</SidebarMenuBadge>
                {/* Sets the AI folder apart from the user's own folders below it. mt-2 mirrors
                    SidebarMenu's gap-2, so the line sits centred between the two rows. */}
                {isScope && index === 0 && childNodes.length > 1 && <SidebarSeparator className="mt-2" />}
              </SidebarMenuItem>
            );
          })}
        </SidebarMenu>
      )}

      {failedSyncDialog}
    </div>
  );
}
