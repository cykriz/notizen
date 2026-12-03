'use client';

import { useMemo, useState } from 'react';
import { Card, CardContent } from '@/components/ui/card';
import { AttachmentItem } from '@/components/AttachmentItem';
import { ConfirmDeleteDialog } from '@/components/ConfirmDeleteDialog';
import { unreferencedAttachments } from '@/lib/attachmentReferences';
import type { Attachment } from '@/lib/types';

interface AttachmentListProps {
  // The body and ALL attachments: the list decides itself what is unlinked, so
  // no caller can hand it a differently filtered list (note page, edit mode
  // and share page must agree on "linked").
  content: string;
  attachments: Attachment[];
  hrefFor: (att: Attachment) => string;
  onInsert?: (att: Attachment) => void;
  // Rejects on failure; the confirm dialog then shows the error.
  onDelete?: (att: Attachment) => Promise<void>;
}

// The "Anhänge" section: every attachment the body does not render inline.
// Hidden entirely when there is none.
export function AttachmentList({ content, attachments, hrefFor, onInsert, onDelete }: AttachmentListProps) {
  const unlinked = useMemo(() => unreferencedAttachments(content, attachments), [content, attachments]);
  // The target outlives the open flag so the closing animation keeps its name.
  const [deleteTarget, setDeleteTarget] = useState<Attachment | null>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const requestDelete = (att: Attachment) => {
    setDeleteTarget(att);
    setDeleteOpen(true);
  };

  if (unlinked.length === 0) {
    return null;
  }

  return (
    <Card className="py-0 shrink-0 max-h-72 overflow-y-auto mx-2 mb-2 z-10 shadow-panel">
      <CardContent className="note-section-padding flex flex-col">
        <h2 className="pt-2 text-sm font-semibold text-muted-foreground">Anhänge</h2>
        <ul aria-label="Anhänge" className="flex flex-col divide-y divide-border">
          {unlinked.map((att) => (
            <AttachmentItem
              key={att.id}
              attachment={att}
              href={hrefFor(att)}
              onInsert={onInsert}
              onRequestDelete={onDelete ? requestDelete : undefined}
            />
          ))}
        </ul>
      </CardContent>
      {onDelete && (
        <ConfirmDeleteDialog
          open={deleteOpen}
          onOpenChange={setDeleteOpen}
          title="Anhang löschen?"
          description={<>&bdquo;{deleteTarget?.originalName}&ldquo; wird dauerhaft gelöscht.</>}
          confirmLabel="Endgültig löschen"
          describeError={() => 'Löschen fehlgeschlagen'}
          onConfirm={async () => {
            if (deleteTarget !== null) {
              await onDelete(deleteTarget);
              setDeleteOpen(false);
            }
          }}
        />
      )}
    </Card>
  );
}
