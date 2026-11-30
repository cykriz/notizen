'use client';

import Link from 'next/link';
import { Badge } from '@/components/ui/badge';
import { SidebarMenuButton, SidebarMenuItem } from '@/components/ui/sidebar';
import type { PaperlessDocument } from '@/lib/paperlessSchemas';
import { formatDate } from '@/lib/utils';
import { documentApiPath, documentPath } from './documentPaths';
import { PAPERLESS_VARIANT } from '@/lib/paperlessConstants';

/** "date · correspondent" — the one line both the sidebar row and the document view show. */
export function documentMeta(doc: Pick<PaperlessDocument, 'created' | 'correspondent'>): string {
  const date = formatDate(doc.created);
  return doc.correspondent === null ? date : `${date} · ${doc.correspondent}`;
}

interface DocumentRowProps {
  doc: PaperlessDocument;
  isActive: boolean;
  onNavigate: () => void;
}

/** One search hit in the sidebar: thumbnail, title, date · correspondent, tags. */
export function DocumentRow({ doc, isActive, onNavigate }: DocumentRowProps) {
  return (
    <SidebarMenuItem>
      <SidebarMenuButton asChild isActive={isActive} className="h-auto items-start gap-3">
        <Link href={documentPath(doc.id)} onClick={onNavigate} data-testid="document-row">
          {/* A live passthrough image, not a static asset: next/image would cache a resized copy. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={documentApiPath(doc.id, PAPERLESS_VARIANT.THUMB)} alt="" loading="lazy" className="h-14 w-10 shrink-0 rounded-sm border bg-muted object-cover object-top" />
          {/* A div, not a span: SidebarMenuButton truncates its last span child, which would
              clip the tag badges into one line instead of letting them wrap. */}
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <span className="truncate">{doc.title}</span>
            <span className="truncate text-xs font-normal text-muted-foreground">{documentMeta(doc)}</span>
            {doc.tags.length > 0 && (
              <span className="flex flex-wrap gap-1">
                {doc.tags.map((tag) => (
                  <Badge key={tag.id} variant="secondary">{tag.name}</Badge>
                ))}
              </span>
            )}
          </div>
        </Link>
      </SidebarMenuButton>
    </SidebarMenuItem>
  );
}
