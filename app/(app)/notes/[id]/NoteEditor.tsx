'use client';

import { MarkdownEditor } from '@/components/MarkdownEditor';
import type { MarkdownEditorHandle } from '@/hooks/useMarkdownEditorHandle';
import { useAutoSave } from '@/hooks/useAutoSave';
import { useAutoShowOutline } from '@/hooks/useAutoShowOutline';
import { useOutlineWorthShowing } from '@/hooks/useOutlineWorthShowing';
import { useDraft } from '@/hooks/useDraft';
import { useFocusOnEditMode } from '@/hooks/useFocusOnEditMode';
import { useNoteAttachments } from '@/hooks/useNoteAttachments';
import { previewModeFor, useNoteInitialState } from '@/hooks/useNoteInitialState';
import { useNoteKeyboardShortcuts } from '@/hooks/useNoteKeyboardShortcuts';
import { PREVIEW_EDIT, PREVIEW_PREVIEW } from '@/lib/constants';
import type { Note } from '@/lib/fsNotes';
import type { UpdateNoteInput } from '@/lib/offlineNotes';
import type { NoteSummary, PreviewMode } from '@/lib/types';
import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { DeleteNoteDialog } from '../../DeleteNoteDialog';
import { useData } from '../../dataContext';
import { NoteHeader } from './NoteHeader';
import { NoteAttachments } from './NoteAttachments';
import { SaveIndicator } from './SaveIndicator';
import { NoteOutline } from '@/components/NoteOutline';
import { extractHeadings } from '@/lib/noteHeadings';

interface NoteEditorProps {
  note: Note;
  allTags: string[];
  notes: NoteSummary[];
}

export function NoteEditor({ note, allTags, notes }: NoteEditorProps) {
  const { updateNote, attachmentChanged } = useData();
  const initial = useNoteInitialState(note);
  const [title, setTitle] = useState(initial.title);
  const [content, setContent] = useState(initial.content);
  const [preview, setPreview] = useState<PreviewMode>(initial.preview);
  // initial.preview comes from the server note so the first render matches the
  // server HTML (see hooks/useClientMounted.ts); initial.content is the draft-aware
  // value, applicable from here on. Mount only — later it would fight the user's toggle.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- post-hydration swap, see above
    setPreview(previewModeFor(initial.content));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- mount only
  }, []);
  const [tags, setTags] = useState<string[]>(note.tags);
  const [outlineVisible, setOutlineVisible] = useState(initial.outlineVisible);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);

  const deferredContent = useDeferredValue(content);
  const headings = useMemo(() => extractHeadings(deferredContent), [deferredContent]);

  // Avoid passing live `content` to memoized NoteHeader — it would re-render on every keystroke.
  const contentRef = useRef(content);
  useEffect(() => {
    contentRef.current = content;
  }, [content]);
  const getContent = useCallback(() => contentRef.current, []);

  const saveContent = useCallback(
    async (id: string, data: UpdateNoteInput) => {
      await updateNote(id, data);
    },
    [updateNote],
  );

  const { saving, saved, handleSavedReset } = useAutoSave({
    noteId: note.id,
    title,
    content,
    originalTitle: note.title,
    originalContent: note.content,
    saveAction: saveContent,
  });

  const { onTitleChange: draftTitle, onContentChange: draftContent } = useDraft({
    noteId: note.id,
    saved,
    initialTitle: title,
    initialContent: content,
  });

  const handleRequestDelete = useCallback(() => {
    setDeleteDialogOpen(true);
  }, []);

  useNoteKeyboardShortcuts({
    title,
    preview,
    setPreview,
    setOutlineVisible,
    onRequestDelete: handleRequestDelete,
  });

  const handleShowPreview = useCallback(() => {
    setPreview(PREVIEW_PREVIEW);
  }, []);

  const handleSwitchToEdit = useCallback(() => {
    setPreview(PREVIEW_EDIT);
  }, []);

  const handleToggleOutline = useCallback(() => {
    setOutlineVisible((v) => !v);
  }, []);

  const handleTitleChange = useCallback(
    (v: string) => {
      setTitle(v);
      handleSavedReset();
      draftTitle(v);
    },
    [handleSavedReset, draftTitle],
  );

  const handleContentChange = useCallback(
    (v: string) => {
      setContent(v);
      handleSavedReset();
      draftContent(v);
    },
    [handleSavedReset, draftContent],
  );

  const editorRef = useRef<MarkdownEditorHandle>(null);

  const { attachments, handleUploaded, handleInsert, handleDelete } = useNoteAttachments({
    noteId: note.id,
    initialAttachments: note.attachments,
    editorRef,
    onAttachmentChange: attachmentChanged,
  });

  useFocusOnEditMode({ editorRef, preview });

  useAutoShowOutline({
    noteId: note.id,
    initialContent: initial.content,
    editorRef,
    setOutlineVisible,
  });

  const showOutlineButton = useOutlineWorthShowing(editorRef, headings.length, preview);

  const handleHeadingClick = useCallback((line: number) => {
    editorRef.current?.scrollToLine(line);
  }, []);

  const handleTagsChange = useCallback(
    (newTags: string[]) => {
      setTags(newTags);
      void updateNote(note.id, { tags: newTags }).catch(console.error);
    },
    [note.id, updateNote],
  );

  return (
    <div className="flex flex-col flex-1 min-h-0">
      <NoteHeader
        noteId={note.id}
        title={title}
        onTitleChange={handleTitleChange}
        preview={preview}
        onShowPreview={handleShowPreview}
        getContent={getContent}
        outlineVisible={outlineVisible}
        onToggleOutline={handleToggleOutline}
        onHeadingClick={handleHeadingClick}
        showOutlineButton={showOutlineButton}
        tags={tags}
        allTags={allTags}
        onTagsChange={handleTagsChange}
        onFileUploaded={handleUploaded}
      />
      <div className="relative flex flex-1 min-h-0 overflow-hidden">
        {outlineVisible && (
          <aside className="note-outline-aside">
            <NoteOutline headings={headings} onHeadingClick={handleHeadingClick} className="flex-1 min-h-0" />
          </aside>
        )}
        <MarkdownEditor
          ref={editorRef}
          value={content}
          onChange={handleContentChange}
          noteId={note.id}
          onFileUploaded={handleUploaded}
          preview={preview}
          notes={notes}
          onSwitchToEdit={handleSwitchToEdit}
        />
        <SaveIndicator saving={saving} saved={saved} />
      </div>
      <NoteAttachments
        noteId={note.id}
        content={deferredContent}
        attachments={attachments}
        onInsert={handleInsert}
        onDelete={handleDelete}
      />
      <DeleteNoteDialog noteId={note.id} noteTitle={title} open={deleteDialogOpen} onOpenChange={setDeleteDialogOpen} />
    </div>
  );
}
