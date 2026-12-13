'use client';

import { Check, Copy } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useCopyToClipboard } from '@/hooks/useCopyToClipboard';

interface NoteCopyRowProps {
  /** Feedback key of the copy flash (useCopyToClipboard). */
  copyKey: string;
  label: string;
  getValue: () => string;
  disabled?: boolean;
}

/** One "…" menu row that copies a value and flashes a check mark. */
export function NoteCopyRow({ copyKey, label, getValue, disabled = false }: NoteCopyRowProps) {
  const { copiedKey, copy } = useCopyToClipboard();

  return (
    <Button
      variant="ghost"
      className="menu-row"
      disabled={disabled}
      onClick={() => {
        void copy(copyKey, getValue());
      }}
    >
      {copiedKey === copyKey ? <Check /> : <Copy />}
      {label}
    </Button>
  );
}
