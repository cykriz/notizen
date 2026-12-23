'use client';

import { useRef, useState } from 'react';
import { X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { TODO_DUE_LABEL, dueDay } from '@/lib/todoDue';
import { cn } from '@/lib/utils';

const INPUT_ID = 'todo-due';
// Without a maximum the browser accepts six-digit years, which are no ISO date.
const MAX_DATE = '9999-12-31';

interface DueDateFieldProps {
  /** The stored value as it is, possibly a timestamp or unreadable; '' = no deadline. */
  value: string;
  onChange: (value: string) => void;
}

/**
 * A half-typed date reports '' just like a cleared field. What keeps it from being
 * saved as "removed" is the browser's own form validation (`badInput`), so the
 * surrounding form must never be `noValidate`.
 */
export function DueDateField({ value, onChange }: DueDateFieldProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  // Half-typed, so `value` is already '' while the field still shows segments.
  const [incomplete, setIncomplete] = useState(false);

  const removable = value !== '' || incomplete;

  const handleRemove = () => {
    // React sees no change from '' to '', so the leftover segments need clearing by hand.
    if (inputRef.current !== null) {
      inputRef.current.value = '';
    }

    setIncomplete(false);
    onChange('');
  };

  return (
    // The head start of basis-10 is the remove button plus its gap, so the date input itself
    // ends up as wide as the flex-1 sibling next to this field.
    <div className={cn('flex-1', { 'basis-10': removable })}>
      <Label className="mb-1.5" htmlFor={INPUT_ID}>
        {TODO_DUE_LABEL} (optional)
      </Label>
      <div className="flex items-center gap-1">
        <Input
          ref={inputRef}
          id={INPUT_ID}
          type="date"
          // Browsers let a date input shrink below its own date, so the floor is explicit.
          className="min-w-max px-2"
          max={MAX_DATE}
          value={dueDay(value) ?? ''}
          onChange={(e) => {
            setIncomplete(e.target.validity.badInput);
            onChange(e.target.value);
          }}
        />
        {removable && (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="text-muted-foreground"
            aria-label={`${TODO_DUE_LABEL} entfernen`}
            onClick={handleRemove}
          >
            <X />
          </Button>
        )}
      </div>
      {value !== '' && dueDay(value) === null && (
        <p className="mt-1 text-xs wrap-anywhere text-muted-foreground">Gespeicherter Wert „{value}“ ist kein lesbares Datum.</p>
      )}
    </div>
  );
}
