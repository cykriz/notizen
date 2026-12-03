'use client';

import { useCallback } from 'react';
import { AttachmentList } from '@/components/AttachmentList';
import { attachmentDownloadPath } from '@/lib/attachmentUpload';
import type { Attachment } from '@/lib/types';

interface NoteAttachmentsProps {
  noteId: string;
  content: string;
  attachments: Attachment[];
  onInsert: (att: Attachment) => void;
  onDelete: (att: Attachment) => Promise<void>;
}

// The note page's "Anhänge" panel under the text, in edit and preview mode.
export function NoteAttachments({ noteId, content, attachments, onInsert, onDelete }: NoteAttachmentsProps) {
  const hrefFor = useCallback((att: Attachment) => attachmentDownloadPath(noteId, att.id), [noteId]);

  return (
    <AttachmentList
      content={content}
      attachments={attachments}
      hrefFor={hrefFor}
      onInsert={onInsert}
      onDelete={onDelete}
    />
  );
}
