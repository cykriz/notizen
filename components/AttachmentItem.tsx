'use client';

import { useState } from 'react';
import { Download, FileInput, Paperclip, Play, Trash2, X } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { MediaAttachment } from '@/components/MediaAttachment';
import { isImageMime, mediaKindForFilename } from '@/lib/mediaTypes';
import type { Attachment } from '@/lib/types';

interface AttachmentItemProps {
  attachment: Attachment;
  href: string;
  // Absent on the read-only share page: no write controls at all.
  onInsert?: (att: Attachment) => void;
  onRequestDelete?: (att: Attachment) => void;
}

function formatSize(bytes: number): string {
  if (bytes < 1024) {
    return `${String(bytes)} B`;
  }

  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(1)} KB`;
  }

  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

// Images get a thumbnail, videos an inline player; every item keeps the row
// with name, type, size and actions. Audio plays from a popover as before.
export function AttachmentItem({ attachment: att, href, onInsert, onRequestDelete }: AttachmentItemProps) {
  const [playerOpen, setPlayerOpen] = useState(false);
  const mediaKind = mediaKindForFilename(att.originalName);
  const isImage = isImageMime(att.mimeType);

  return (
    <li className="flex flex-col gap-2 py-2">
      {isImage && (
        <a href={href} target="_blank" rel="noopener" className="self-start">
          {/* Raw img: the source is a cookie- or token-gated route the image optimizer cannot fetch. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={href} alt={att.originalName} loading="lazy" className="max-h-40 max-w-full rounded-md border object-contain" />
        </a>
      )}
      {mediaKind === 'video' && <MediaAttachment kind="video" src={href} className="max-h-60" />}

      <div className="flex items-center gap-3">
        <Paperclip className="h-4 w-4 shrink-0 text-muted-foreground" />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium">{att.originalName}</p>
          <div className="mt-0.5 flex items-center gap-2">
            <Badge variant="secondary">{att.mimeType}</Badge>
            <span className="text-xs text-muted-foreground">{formatSize(att.size)}</span>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          {mediaKind === 'audio' && (
            <Popover open={playerOpen} onOpenChange={setPlayerOpen}>
              <PopoverTrigger asChild>
                <Button variant="ghost" size="icon-xs" aria-label="Abspielen">
                  <Play />
                </Button>
              </PopoverTrigger>
              <PopoverContent align="end" className="w-80">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <p className="truncate text-sm font-medium">{att.originalName}</p>
                  <Button
                    variant="ghost"
                    size="icon-xs"
                    aria-label="Schließen"
                    onClick={() => {
                      setPlayerOpen(false);
                    }}
                  >
                    <X />
                  </Button>
                </div>
                <MediaAttachment kind="audio" src={href} />
              </PopoverContent>
            </Popover>
          )}
          {onInsert && (
            <Button
              variant="ghost"
              size="icon-xs"
              aria-label="In Text einfügen"
              title="In Text einfügen"
              onClick={() => {
                onInsert(att);
              }}
            >
              <FileInput />
            </Button>
          )}
          <Button variant="ghost" size="icon-xs" asChild>
            <a href={href} download={att.originalName} aria-label="Herunterladen" title="Herunterladen">
              <Download />
            </a>
          </Button>
          {onRequestDelete && (
            <Button
              variant="ghost"
              size="icon-xs"
              aria-label="Anhang löschen"
              title="Anhang löschen"
              onClick={() => {
                onRequestDelete(att);
              }}
            >
              <Trash2 className="text-destructive" />
            </Button>
          )}
        </div>
      </div>
    </li>
  );
}
