'use client';

import { useMemo } from 'react';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { OUTLINE_LABEL } from '@/lib/noteHeaderConstants';
import { extractHeadings, type HeadingItem } from '@/lib/noteHeadings';

interface NoteOutlineProps {
  content?: string;
  // Pre-extracted headings; pass these to avoid scanning `content` twice when
  // the parent already needs them (e.g. to gate a wrapper element).
  headings?: HeadingItem[];
  // index is the heading's position in document order — useful for callers
  // that want to scroll a rendered preview without recounting headings.
  onHeadingClick?: (line: number, index: number) => void;
  className?: string;
}

const LEVEL_INDENT: Record<number, string> = {
  1: 'pl-4',
  2: 'pl-7',
  3: 'pl-10',
  4: 'pl-13',
  5: 'pl-16',
  6: 'pl-19',
};

export function NoteOutline({ content, headings: providedHeadings, onHeadingClick, className }: NoteOutlineProps) {
  const headings = useMemo(
    () => providedHeadings ?? extractHeadings(content ?? ''),
    [providedHeadings, content],
  );

  if (headings.length === 0) {
    return (
      <div className={cn('flex items-center justify-center h-full text-muted-foreground text-xs', className)}>
        Keine Überschriften
      </div>
    );
  }

  return (
    <nav className={cn('py-4 overflow-y-auto h-full', className)}>
      <p className="px-4 mb-2 text-xs font-medium text-muted-foreground uppercase tracking-wider">{OUTLINE_LABEL}</p>
      <ul className="px-1">
        {headings.map((heading, idx) => (
          <li key={`${String(heading.line)}-${String(idx)}`}>
            <Button
              variant="ghost"
              className={cn(
                'w-full min-w-0 justify-start rounded-md h-auto px-0 pr-4 py-0.5 text-sm leading-10 text-muted-foreground hover:text-foreground',
                LEVEL_INDENT[heading.level] ?? 'pl-4',
                { 'font-medium text-foreground': heading.level === 1 },
              )}
              title={heading.text}
              onClick={() => {
                onHeadingClick?.(heading.line, idx);
              }}
            >
              <span className="truncate">{heading.text}</span>
            </Button>
          </li>
        ))}
      </ul>
    </nav>
  );
}
