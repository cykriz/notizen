import { useCallback, useState, type RefObject } from 'react';

import type { MarkdownEditorHandle } from '@/hooks/useMarkdownEditorHandle';
import { buildMarkdownLink } from '@/lib/attachmentUpload';
import type { Attachment } from '@/lib/fsNotes';
import type { AttachmentChange } from '@/lib/offlineAttachments';

interface UseNoteAttachmentsOptions {
  noteId: string;
  initialAttachments: Attachment[];
  // "In Text einfügen" goes through the editor: at the cursor in edit mode,
  // appended in preview mode (MarkdownEditorHandle.insertLink).
  editorRef: RefObject<MarkdownEditorHandle | null>;
  // Reports the change to the shared note list so the sidebar badge follows —
  // nothing else does, see lib/offlineAttachments.ts. Same signature as the
  // context action, so NoteEditor can pass it straight through.
  onAttachmentChange: (noteId: string, change: AttachmentChange) => void;
}

export function useNoteAttachments({
  noteId,
  initialAttachments,
  editorRef,
  onAttachmentChange,
}: UseNoteAttachmentsOptions) {
  const [attachments, setAttachments] = useState<Attachment[]>(initialAttachments);

  const handleUploaded = useCallback(
    (att: Attachment) => {
      setAttachments((prev) => [...prev, att]);
      onAttachmentChange(noteId, { added: att });
    },
    [noteId, onAttachmentChange],
  );

  const handleInsert = useCallback(
    (att: Attachment) => {
      editorRef.current?.insertLink(buildMarkdownLink(att, noteId));
    },
    [editorRef, noteId],
  );

  // Only unlinked attachments are listed, so there is never a body link to
  // strip here. Throws on failure so the confirm dialog can say so.
  const handleDelete = useCallback(
    async (att: Attachment) => {
      const res = await fetch(`/api/notes/${noteId}/attachments/${att.id}`, { method: 'DELETE' });
      if (!res.ok) {
        throw new Error(`Attachment delete failed: ${String(res.status)}`);
      }

      setAttachments((prev) => prev.filter((a) => a.id !== att.id));
      onAttachmentChange(noteId, { removedId: att.id });
    },
    [noteId, onAttachmentChange],
  );

  return { attachments, handleUploaded, handleInsert, handleDelete };
}
