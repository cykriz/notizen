'use client';

import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Popover, PopoverArrow, PopoverContent, PopoverTrigger } from '@/components/ui/popover';

interface MenuPopoverProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Accessible name and tooltip of the trigger. */
  triggerLabel: string;
  /** What the trigger shows: an icon, optionally followed by text. */
  triggerContent: ReactNode;
  triggerSize?: 'icon-xs' | 'xs';
  triggerClassName?: string;
  /** Accent the trigger beyond "open", e.g. while an upload or read-aloud runs. */
  active?: boolean;
  /** Width of the panel. */
  contentClassName?: string;
  /** Passed to the panel; preventDefault keeps focus where the content's action put it. */
  onCloseAutoFocus?: (event: Event) => void;
  children: ReactNode;
}

/**
 * The one trigger + popover shell of the end-aligned icon menus with an arrow: the note "…" menus
 * (header, sidebar rows), ChoicePopover and ReadAloudControls. Placement and arrow are fixed here on
 * purpose, so these menus cannot drift apart; callers only choose the trigger and the body. Not for
 * TagBreadcrumb's path menu (start-aligned, no arrow, scroll cap) — a different shape on purpose.
 */
export function MenuPopover({
  open,
  onOpenChange,
  triggerLabel,
  triggerContent,
  triggerSize = 'icon-xs',
  triggerClassName,
  active = false,
  contentClassName,
  onCloseAutoFocus,
  children,
}: MenuPopoverProps) {
  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      <PopoverTrigger asChild>
        <Button
          size={triggerSize}
          variant="ghost"
          aria-label={triggerLabel}
          title={triggerLabel}
          className={cn(triggerClassName, { 'bg-accent': open || active })}
        >
          {triggerContent}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" sideOffset={-3} className={contentClassName} onCloseAutoFocus={onCloseAutoFocus}>
        <PopoverArrow className="-translate-y-1/2" />
        {children}
      </PopoverContent>
    </Popover>
  );
}
