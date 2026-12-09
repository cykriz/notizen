'use client';

import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { ChevronLeft } from 'lucide-react';
import { DROP_TARGET_ACTIVE, DROP_TARGET_AVAILABLE, SIDEBAR_BREADCRUMB_BUTTON } from './sidebarIconStyles';
import { useNoteDragActive } from './useNoteDragActive';

/** Drag-and-drop wiring for the back button: TagNavigation owns the drop logic, the
 *  breadcrumb supplies the target path — the same one its click jumps to. */
export interface FolderDropTarget {
  onDragOver: (e: React.DragEvent, path: string) => void;
  onDrop: (e: React.DragEvent, path: string) => void;
  dragOverPath: string | null;
}

interface TagParentButtonProps {
  parentPath: string;
  label: string;
  onJump: () => void;
  // A note dropped here moves one level up; absent = no drop target.
  drop?: FolderDropTarget;
}

/** The breadcrumb's one-level-up button — also a drop target that moves a note to the parent. */
export function TagParentButton({ parentPath, label, onJump, drop }: TagParentButtonProps) {
  const noteDragActive = useNoteDragActive();
  const available = drop !== undefined && noteDragActive;
  // Tied to the live drag: dragOverPath is not reset when a drag ends outside every target.
  const active = available && drop.dragOverPath === parentPath;

  return (
    <Button
      variant="ghost"
      size="icon-xs"
      className={cn(SIDEBAR_BREADCRUMB_BUTTON, {
        // Marked during any note drag, so the button reads as a place to drop on.
        [DROP_TARGET_AVAILABLE]: available && !active,
        // Through both states, so the chevron keeps its colour when the pointer arrives.
        'text-primary': available,
        [DROP_TARGET_ACTIVE]: active,
      })}
      aria-label={label}
      title={label}
      onClick={onJump}
      onDragOver={drop && ((e) => {
        drop.onDragOver(e, parentPath);
      })}
      onDrop={drop && ((e) => {
        drop.onDrop(e, parentPath);
      })}
    >
      {/* Pings until the pointer arrives; then the steady hover highlight takes over. Not
          for reduced motion. pointer-events-none keeps drag events on the button itself.
          Half the button's size: the ping keyframes scale ×2 (Tailwind's `ping`, slowed from
          1s to 2s), so the ring ends exactly at the button's edge — any larger and the
          breadcrumb's overflow-hidden clips it. */}
      {available && !active && (
        <span aria-hidden className="pointer-events-none absolute inset-[25%] rounded-md ring-2 ring-primary/60 motion-safe:animate-[ping_2s_cubic-bezier(0,0,0.2,1)_infinite] motion-reduce:hidden" />
      )}
      <ChevronLeft />
    </Button>
  );
}
