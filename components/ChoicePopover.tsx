'use client';

import { useState, type ReactNode } from 'react';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { MenuPopover } from './MenuPopover';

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

interface ChoiceRowsProps<T extends string> {
  ids: readonly T[];
  value: T;
  onSelect: (id: T) => void;
  labelOf: (id: T) => string;
}

/** The single-choice rows: the one place the one-of-n row look and its active marker live. */
export function ChoiceRows<T extends string>({ ids, value, onSelect, labelOf }: ChoiceRowsProps<T>) {
  return (
    <div className="flex flex-col gap-1">
      {ids.map((id) => (
        <Button
          key={id}
          variant="ghost"
          className={cn('menu-row', { 'bg-accent': id === value })}
          aria-pressed={id === value}
          onClick={() => {
            onSelect(id);
          }}
        >
          {labelOf(id)}
        </Button>
      ))}
    </div>
  );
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
    <MenuPopover
      open={open}
      onOpenChange={setOpen}
      triggerLabel={triggerLabel}
      triggerContent={triggerContent}
      triggerSize={triggerSize}
      triggerClassName={triggerClassName}
      contentClassName="w-48"
    >
      <ChoiceRows
        ids={ids}
        value={value}
        onSelect={(id) => {
          onSelect(id);
          if (closeOnSelect) {
            setOpen(false);
          }
        }}
        labelOf={labelOf}
      />
    </MenuPopover>
  );
}
