'use client';

import { Check, Copy, Loader2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { formatExpiresAt } from '@/lib/shareFormat';
import type { ShareRecord } from '@/lib/shareTypes';

export interface ShareNoteBodyProps {
  fetched: boolean;
  info: ShareRecord | null;
  shareUrl: string;
  copied: boolean;
  // Stays true for the rest of this mount once a copy succeeded; `copied` only flashes.
  linkCopied: boolean;
  pending: boolean;
  presetUpdated: boolean;
  error: string | null;
  onCopy: () => void;
  onRevoke: () => void;
  onCreate: () => void;
}

// One live region per view (error first). Always mounted so screen readers announce
// changes; `empty:sr-only` takes it out of the layout while it has nothing to say.
function StatusLine({ error, message }: { error: string | null; message: string | null }) {
  return (
    <p
      className={cn('flex items-center gap-1 text-xs empty:sr-only', {
        'text-destructive': error !== null,
        'text-muted-foreground': error === null,
      })}
      aria-live="polite"
      role="status"
    >
      {error ?? (message !== null && (
        <>
          <Check className="size-3.5 text-success" aria-hidden />
          {message}
        </>
      ))}
    </p>
  );
}

function statusMessage(linkCopied: boolean, presetUpdated: boolean): string | null {
  if (presetUpdated) {
    return 'Gültigkeit aktualisiert';
  }

  return linkCopied ? 'Link in die Zwischenablage kopiert' : null;
}

export function ShareNoteBody({
  fetched,
  info,
  shareUrl,
  copied,
  linkCopied,
  pending,
  presetUpdated,
  error,
  onCopy,
  onRevoke,
  onCreate,
}: ShareNoteBodyProps) {
  if (!fetched) {
    return <Skeleton className="h-9 w-full" />;
  }

  if (info) {
    return (
      <>
        <div className="flex items-center gap-2">
          <Input readOnly value={shareUrl} className="flex-1 text-xs" />
          <Button size="icon-sm" variant="outline" onClick={onCopy} aria-label="Link kopieren">
            {copied ? <Check /> : <Copy />}
          </Button>
        </div>
        <p className="text-xs text-muted-foreground">Gültig bis: {formatExpiresAt(info.expiresAt)}</p>
        <StatusLine error={error} message={statusMessage(linkCopied, presetUpdated)} />
        <Button variant="outline" onClick={onRevoke} disabled={pending}>
          {pending ? <Loader2 className="animate-spin" /> : null}
          Widerrufen
        </Button>
      </>
    );
  }

  return (
    <>
      <Button onClick={onCreate} disabled={pending}>
        {pending ? <Loader2 className="animate-spin" /> : null}
        Teilen-Link erstellen
      </Button>
      <StatusLine error={error} message={null} />
    </>
  );
}
