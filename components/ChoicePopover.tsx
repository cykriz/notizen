'use client';

import { useState, type ReactNode } from 'react';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Popover, PopoverArrow, PopoverContent, PopoverTrigger } from '@/components/ui/popover';

interface ChoicePopoverProps<T extends string> {
  ids: readonly T[];
  value: T;
  onSelect: (id: T) => void;
  labelOf: (id: T) => string;
  /** Accessible name and tooltip of the trigger. */
  triggerLabel: string;
  /** What the trigger shows: an icon, optionally followed by text. */
  triggerContent: ReactNode;
  triggerSize?: 'icon-xs' | 'xs';
  triggerClassName?: string;
  /** Close once a row is picked. Off for menus whose effect is judged live, row after row
   *  (font size); on where one pick settles it (sort field). */
  closeOnSelect?: boolean;
}

/**
 * A trigger button opening a popover of single-choice `menu-row`s; the active row is marked
 * with `bg-accent` + `aria-pressed`. Shared by every one-of-n menu (note font size, tag-folder
 * sort field), so the rows' look and active marker are defined once.
 */
export function ChoicePopover<T extends string>({
  ids,
  value,
  onSelect,
  labelOf,
  triggerLabel,
  triggerContent,
  triggerSize = 'icon-xs',
  triggerClassName,
  closeOnSelect = false,
}: ChoicePopoverProps<T>) {
  const [open, setOpen] = useState(false);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          size={triggerSize}
          variant="ghost"
          aria-label={triggerLabel}
          title={triggerLabel}
          className={cn(triggerClassName, { 'bg-accent': open })}
        >
          {triggerContent}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" sideOffset={-3} className="w-48">
        <PopoverArrow className="-translate-y-1/2" />
        <div className="flex flex-col gap-1">
          {ids.map((id) => (
            <Button
              key={id}
              variant="ghost"
              className={cn('menu-row', { 'bg-accent': id === value })}
              aria-pressed={id === value}
              onClick={() => {
                onSelect(id);
                if (closeOnSelect) {
                  setOpen(false);
                }
              }}
            >
              {labelOf(id)}
            </Button>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  );
}
