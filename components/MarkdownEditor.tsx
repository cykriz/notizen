'use client';
import { forwardRef, memo, useCallback, useEffect, useMemo, useRef } from 'react';

import { usePreviewCheckbox } from '@/hooks/usePreviewCheckbox';

import { MarkdownEditorToolbar } from '@/components/MarkdownEditorToolbar';
import { MarkdownPreview } from '@/components/MarkdownPreview';
import { NoteLinkPicker } from '@/components/NoteLinkPicker';
import { PreviewCheckboxContext } from '@/components/PreviewCheckbox';
import { UploadOverlay } from '@/components/UploadOverlay';
import { editorBasicSetup, staticExtensions } from '@/components/markdownEditorSetup';
import { useColorMode } from '@/hooks/useColorMode';
import { useFileDrop } from '@/hooks/useFileDrop';
import { useLineTransform } from '@/hooks/useLineTransform';
import { useMarkdownEditorHandle, type MarkdownEditorHandle } from '@/hooks/useMarkdownEditorHandle';
import { useNoteLinkPicker } from '@/hooks/useNoteLinkPicker';
import { PREVIEW_EDIT } from '@/lib/constants';
import { getSourceOffsetFromClick } from '@/lib/previewClickToOffset';
import { remarkLooseListGaps } from '@/lib/remarkLooseListGaps';
import { remarkSourceOffset } from '@/lib/remarkSourceOffset';
import { cn } from '@/lib/utils';
import { indentMore } from '@codemirror/commands';
import { markdown, markdownLanguage } from '@codemirror/lang-markdown';
import { EditorView } from '@codemirror/view';
import CodeMirror, { type ReactCodeMirrorRef, type ViewUpdate } from '@uiw/react-codemirror';

import type { Attachment } from '@/lib/fsNotes';
import type { NoteSummary, PreviewMode } from '@/lib/types';
import type { Extension } from '@codemirror/state';

interface MarkdownEditorProps {
  value: string;
  onChange: (v: string) => void;
  noteId?: string;
  onFileUploaded?: (attachment: Attachment) => void;
  preview?: PreviewMode;
  notes?: NoteSummary[];
  onSwitchToEdit?: () => void;
  placeholder?: string;
}

export const MarkdownEditor = memo(
  forwardRef<MarkdownEditorHandle, MarkdownEditorProps>(function MarkdownEditor(
    { value, onChange, noteId, onFileUploaded, preview = 'edit', notes, onSwitchToEdit,
      placeholder = 'Schreibe hier deine Notiz …' },
    ref,
  ) {
    const wrapperRef = useRef<HTMLDivElement>(null);
    const previewScrollRef = useRef<HTMLDivElement>(null);
    const cmRef = useRef<ReactCodeMirrorRef>(null);
    const viewRef = useRef<EditorView | null>(null);
    const getView = useCallback(() => cmRef.current?.view ?? null, []);

    const isEditing = preview === PREVIEW_EDIT;
    const pendingCursorPosRef = useRef<number | null>(null);
    const valueRef = useRef(value);
    useEffect(() => {
      valueRef.current = value;
    }, [value]);

    const { dragging, uploadProgress, fileDropExtension, handleDrop, handleDragOver, handleDragLeave } = useFileDrop({
      noteId,
      viewRef,
      onFileUploaded,
      wrapperRef,
      valueRef,
      onChange,
    });
    const { increaseHeading, addOrToggleCheckbox } = useLineTransform(viewRef);
    const { pickerOpen, setPickerOpen, handleNoteSelect, checkLinkTrigger, noteLinkExtension } = useNoteLinkPicker({
      viewRef,
      notes,
    });

    // Called once when CodeMirror mounts; stores the editor ref and places cursor
    const handleCreateEditor = useCallback((view: EditorView) => {
      viewRef.current = view;
      const pending = pendingCursorPosRef.current;
      pendingCursorPosRef.current = null;

      if (pending !== null && pending >= 0 && pending <= view.state.doc.length) {
        const line = view.state.doc.lineAt(pending);
        view.dispatch({
          selection: { anchor: line.to },
          effects: EditorView.scrollIntoView(line.to, { y: 'center' }),
        });
      } else {
        const end = view.state.doc.length;
        view.dispatch({ selection: { anchor: end }, scrollIntoView: true });
      }
    }, []);

    const handlePreviewClick = useCallback(
      (e: React.MouseEvent<HTMLDivElement>) => {
        const target = e.target;

        if (!(target instanceof HTMLElement)) {
          return;
        }

        if (target.closest('a') || target.closest('[data-slot="checkbox"]')) {
          return;
        }

        // No source offset (padding, empty space below the content) still enters
        // edit mode — the cursor then lands at the end of the note.
        pendingCursorPosRef.current = getSourceOffsetFromClick(target);
        onSwitchToEdit?.();
      },
      [onSwitchToEdit],
    );

    const markdownExtension = useMemo(() => markdown({ base: markdownLanguage }), []);
    const extensions = useMemo<Extension[]>(
      () => [...staticExtensions, markdownExtension, fileDropExtension, noteLinkExtension],
      [markdownExtension, fileDropExtension, noteLinkExtension],
    );

    const onChangeRef = useRef(onChange);
    useEffect(() => {
      onChangeRef.current = onChange;
    }, [onChange]);
    useMarkdownEditorHandle(ref, { getView, wrapperRef, previewScrollRef, valueRef, onChangeRef });

    const handleIndentMore = useCallback(() => {
      if (viewRef.current) {
        indentMore(viewRef.current);
      }
    }, []);

    const handleCMChange = useCallback(
      (val: string, viewUpdate: ViewUpdate) => {
        const cursor = viewUpdate.state.selection.main.head;
        if (checkLinkTrigger(val, cursor, viewUpdate.view)) {
          return;
        }

        onChange(val);
      },
      [checkLinkTrigger, onChange],
    );

    // 'dark' matches the data-color-mode attribute the wrapper below renders.
    const colorMode = useColorMode('dark');
    const { checkboxCtx, previewComponents } = usePreviewCheckbox(value, onChange);
    const previewRemarkPlugins = useMemo(() => [remarkSourceOffset, remarkLooseListGaps], []);

    return (
      <div
        ref={wrapperRef}
        data-color-mode={colorMode}
        className={cn('w-full flex-1 min-w-0 min-h-0 flex flex-col relative', { 'ring-2 ring-primary': dragging })}
        onDrop={handleDrop}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
      >
        {isEditing ? (
          <CodeMirror
            ref={cmRef}
            value={value}
            onChange={handleCMChange}
            onCreateEditor={handleCreateEditor}
            extensions={extensions}
            theme={colorMode === 'dark' ? 'dark' : 'light'}
            basicSetup={editorBasicSetup}
            className="flex-1 min-h-0"
            placeholder={placeholder}
          />
        ) : (
          <PreviewCheckboxContext.Provider value={checkboxCtx}>
            <div ref={previewScrollRef} className="h-full overflow-y-auto overscroll-contain cursor-text" onClick={handlePreviewClick}>
              <MarkdownPreview source={value} components={previewComponents} remarkPlugins={previewRemarkPlugins} />
            </div>
          </PreviewCheckboxContext.Provider>
        )}
        {dragging && (
          <div className="absolute inset-0 flex items-center justify-center bg-accent/80 pointer-events-none z-10">
            <p className="text-sm font-medium text-accent-foreground">Loslassen zum Hochladen</p>
          </div>
        )}
        <UploadOverlay progress={uploadProgress} />
        {notes && (
          <NoteLinkPicker notes={notes} open={pickerOpen} onOpenChange={setPickerOpen} onSelect={handleNoteSelect} />
        )}
        {isEditing && (
          <MarkdownEditorToolbar
            onIncreaseHeading={increaseHeading}
            onIndentMore={handleIndentMore}
            onAddOrToggleCheckbox={addOrToggleCheckbox}
          />
        )}
      </div>
    );
  }),
);
