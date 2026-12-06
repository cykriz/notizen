'use client';

import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { FAILED_SYNC_OPEN_LABEL } from '@/lib/failedSyncConstants';
import {
  TAG_BREADCRUMB_TO_ROOT_LABEL,
  TAG_BREADCRUMB_UP_LABEL,
  TAG_FOLDER_DELETE_LABEL,
  TAG_ROOT_LABEL,
  tagBreadcrumbJumpLabel,
} from '@/lib/tagConstants';
import { ancestorTagPaths, leafTagSegment, parentTagPath } from '@/lib/tagTree';
import { cn } from '@/lib/utils';
import { ChevronLeft, ChevronsLeft, CloudAlert, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { DeleteTagFolderDialog } from './DeleteTagFolderDialog';
import { SIDEBAR_BREADCRUMB_ICON } from './sidebarIconStyles';
import { TagPathMenuRow } from './TagPathMenuRow';

interface TagBreadcrumbProps {
  currentPath: string;
  setCurrentPath: (path: string) => void;
  // True for the synthetic sync-fehler folder, which gets an inspector button
  // instead of a delete button — its notes are not really tagged.
  isFailedSyncTag: boolean;
  onOpenFailedSync: () => void;
  onFolderDeleted: () => void;
  deleteOpen: boolean;
  setDeleteOpen: (open: boolean) => void;
}

/**
 * The current folder's name plus its actions. A 16rem sidebar cannot hold the path
 * and a readable folder name at once, so the path lives entirely in the back button —
 * as its menu, or one level below root as the jump the button makes itself — and the
 * name gets the whole row.
 */
export function TagBreadcrumb({
  currentPath,
  setCurrentPath,
  isFailedSyncTag,
  onOpenFailedSync,
  onFolderDeleted,
  deleteOpen,
  setDeleteOpen,
}: TagBreadcrumbProps) {
  // The path whose menu is open, not a bare flag: the path also moves without the user
  // (useTagStateSync re-targets it when a sync alters the open note's tags), and a value
  // left over from the old path can never match the new one, so a menu whose folder is
  // gone cannot reappear by itself.
  const [openFor, setOpenFor] = useState('');
  const ancestors = ancestorTagPaths(currentPath);
  // One level below root, the menu would hold a single row — the same jump the
  // one-level-up button already makes. So the menu (two chevrons) exists only when there
  // is a choice of several; the one-step button (one chevron) is always there.
  const hasMenu = ancestors.length > 0;
  const parentPath = parentTagPath(currentPath);
  const parentLabel = hasMenu ? tagBreadcrumbJumpLabel(parentPath) : TAG_BREADCRUMB_TO_ROOT_LABEL;

  const jumpTo = (path: string) => {
    setCurrentPath(path);
    setOpenFor('');
  };

  // Icons at the size of the folder rows below, so the header reads as part of the list.
  const iconButtonClass = cn('shrink-0', SIDEBAR_BREADCRUMB_ICON);

  return (
    <div className="flex min-w-0 items-center gap-1 overflow-hidden text-sidebar-foreground/70">
      {/* Below md, icon-xs widens each hit area by 9px per side (button.tsx). Between the two
          chevrons those would overlap, so their facing sides stay flush (after:right-0 /
          after:left-0) and the arrows can sit close; the outer sides keep the enlargement. */}
      <div className="flex shrink-0 items-center gap-1">
        {hasMenu && (
          <Popover
            open={openFor === currentPath}
            onOpenChange={(open) => {
              setOpenFor(open ? currentPath : '');
            }}
          >
            <PopoverTrigger asChild>
              <Button
                variant="ghost"
                size="icon-xs"
                className={cn(iconButtonClass, 'data-[state=open]:bg-accent max-md:after:right-0')}
                aria-label={TAG_BREADCRUMB_UP_LABEL}
                title={TAG_BREADCRUMB_UP_LABEL}
              >
                <ChevronsLeft />
              </Button>
            </PopoverTrigger>
            {/* Tag paths are free-form, so this list has no natural length limit. Radix can
              flip or shift the popover to fit but never scroll it, so without the cap the
              deepest ancestors of a very deep path fall off the screen unreachably. */}
            <PopoverContent
              align="start"
              className="flex max-h-(--radix-popover-content-available-height) w-56 flex-col gap-1 overflow-y-auto p-1"
            >
              {/* Path order, so the menu reads like the path: root first, direct parent last. */}
              <TagPathMenuRow
                label={TAG_ROOT_LABEL}
                onSelect={() => {
                  jumpTo('');
                }}
              />
              {ancestors.map((ancestor, i) => (
                <TagPathMenuRow
                  key={ancestor.path}
                  label={ancestor.segment}
                  depth={i + 1}
                  // Two ancestors of one path can share a segment name; the full path
                  // in the tooltip is what tells them apart.
                  title={tagBreadcrumbJumpLabel(ancestor.path)}
                  onSelect={() => {
                    jumpTo(ancestor.path);
                  }}
                />
              ))}
            </PopoverContent>
          </Popover>
        )}
        <Button
          variant="ghost"
          size="icon-xs"
          className={cn(iconButtonClass, { 'max-md:after:left-0': hasMenu })}
          aria-label={parentLabel}
          title={parentLabel}
          onClick={() => {
            jumpTo(parentPath);
          }}
        >
          <ChevronLeft />
        </Button>
      </div>

      {/* The full path is the tooltip, since the row itself no longer shows it. Text size
          of the folder rows below (SidebarMenuButton's default size). Wraps rather than
          truncates: a one-line fit depends on the system font, and the
          current folder must always read in full — wrap-anywhere breaks a single long word too. */}
      <span
        className="min-w-0 flex-1 px-1 text-base font-medium wrap-anywhere text-sidebar-foreground md:text-sm"
        title={currentPath}
      >
        {leafTagSegment(currentPath)}
      </span>

      {isFailedSyncTag ? (
        <Button
          variant="ghost"
          size="icon-xs"
          onClick={onOpenFailedSync}
          className={cn(iconButtonClass, 'text-destructive hover:text-destructive')}
          title={FAILED_SYNC_OPEN_LABEL}
        >
          <CloudAlert />
        </Button>
      ) : (
        <>
          <Button
            variant="ghost"
            size="icon-xs"
            onClick={() => {
              setDeleteOpen(true);
            }}
            className={cn(iconButtonClass, 'text-destructive hover:text-destructive')}
            title={TAG_FOLDER_DELETE_LABEL}
          >
            <Trash2 />
          </Button>
          <DeleteTagFolderDialog
            path={currentPath}
            open={deleteOpen}
            onOpenChange={setDeleteOpen}
            onDeleted={onFolderDeleted}
          />
        </>
      )}
    </div>
  );
}
