'use client';

import { Check, Copy } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { useCopyToClipboard } from '@/hooks/useCopyToClipboard';
import { NOTE_HEADER_ICON } from '../../sidebarIconStyles';

interface NoteCopyRowProps {
  /** Feedback key of the copy flash (useCopyToClipboard). */
  copyKey: string;
  label: string;
  getValue: () => string;
  disabled?: boolean;
  /** A header icon button (label as tooltip/aria-label) instead of a menu row. */
  iconOnly?: boolean;
  className?: string;
}

/** One "…" menu row (or, with `iconOnly`, a header icon button) that copies a value and flashes a check mark. */
export function NoteCopyRow({ copyKey, label, getValue, disabled = false, iconOnly = false, className }: NoteCopyRowProps) {
  const { copiedKey, copy } = useCopyToClipboard();

  return (
    <Button
      variant="ghost"
      size={iconOnly ? 'icon-xs' : 'default'}
      aria-label={iconOnly ? label : undefined}
      title={iconOnly ? label : undefined}
      className={cn({ 'menu-row': !iconOnly, [NOTE_HEADER_ICON]: iconOnly }, className)}
      disabled={disabled}
      onClick={() => {
        void copy(copyKey, getValue());
      }}
    >
      {copiedKey === copyKey ? <Check /> : <Copy />}
      {!iconOnly && label}
    </Button>
  );
}
