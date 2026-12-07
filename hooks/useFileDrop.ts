import { useState, useCallback, useRef, useEffect, useMemo, type RefObject } from 'react';
import { EditorView } from '@codemirror/view';
import type { Attachment } from '@/lib/fsNotes';
import { uploadFiles, type UploadProgress } from '@/lib/attachmentUpload';
import { isImageMime } from '@/lib/mediaTypes';
import { insertLinksAtCursor, insertOrAppendLinks } from '@/lib/editorInsert';

interface UseFileDropOptions {
  noteId?: string;
  viewRef: RefObject<EditorView | null>;
  onFileUploaded?: (attachment: Attachment) => void;
  wrapperRef: RefObject<HTMLDivElement | null>;
  // Current editor content + onChange — used to append links when no CodeMirror
  // view exists (i.e. in preview mode, where uploads must still work).
  valueRef?: RefObject<string>;
  onChange?: (value: string) => void;
}

export function useFileDrop({ noteId, viewRef, onFileUploaded, wrapperRef, valueRef, onChange }: UseFileDropOptions) {
  const [dragging, setDragging] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<UploadProgress | null>(null);

  const startProgress = useCallback((files: File[]) => {
    setUploadProgress({ fileIndex: 1, fileCount: files.length, fileName: files[0].name, percent: 0 });
  }, []);

  const noteIdRef = useRef(noteId);
  const onFileUploadedRef = useRef(onFileUploaded);

  useEffect(() => {
    noteIdRef.current = noteId;
    onFileUploadedRef.current = onFileUploaded;
  }, [noteId, onFileUploaded]);

  const notifyUploaded = useCallback((att: Attachment) => {
    onFileUploadedRef.current?.(att);
  }, []);

  // CM6 extension that intercepts image paste events before the editor processes them
  const fileDropExtension = useMemo(
    () =>
      // The handlers read the refs at paste/drop time, never during render.
      // eslint-disable-next-line react-hooks/refs -- false positive, see above
      EditorView.domEventHandlers({
        paste(event, view) {
          const imageFiles = Array.from(event.clipboardData?.items ?? [])
            .filter((i) => isImageMime(i.type))
            .map((i) => i.getAsFile())
            .filter((f): f is File => f !== null);
          if (imageFiles.length === 0 || noteIdRef.current === undefined) {
            return false;
          }

          event.preventDefault();
          startProgress(imageFiles);
          void uploadFiles(imageFiles, noteIdRef.current, {
            onUploaded: notifyUploaded,
            onProgress: setUploadProgress,
          })
            .then(({ links }) => {
              insertLinksAtCursor(view, links);
            })
            .catch(() => {
              // Network error — insertion ignored
            })
            .finally(() => {
              setUploadProgress(null);
            });
          return true;
        },
      }),
    [notifyUploaded, startProgress],
  );

  const handleDrop = useCallback(
    async (e: React.DragEvent) => {
      e.preventDefault();
      e.stopPropagation();
      setDragging(false);
      const id = noteIdRef.current;
      if (id === undefined || e.dataTransfer.files.length === 0) {
        return;
      }

      const files = Array.from(e.dataTransfer.files);
      startProgress(files);
      try {
        const { links } = await uploadFiles(files, id, {
          onUploaded: notifyUploaded,
          onProgress: setUploadProgress,
        });
        if (onChange && valueRef) {
          insertOrAppendLinks(viewRef.current, valueRef.current, onChange, links);
        } else if (viewRef.current) {
          insertLinksAtCursor(viewRef.current, links);
        }
      } catch {
        // Network error — upload ignored
      } finally {
        setUploadProgress(null);
      }
    },
    [viewRef, notifyUploaded, onChange, valueRef, startProgress],
  );

  const handleDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (noteIdRef.current !== undefined) {
      setDragging(true);
    }
  }, []);

  const handleDragLeave = useCallback(
    (e: React.DragEvent) => {
      if (wrapperRef.current && !wrapperRef.current.contains(e.relatedTarget as Node)) {
        setDragging(false);
      }
    },
    [wrapperRef],
  );

  return { dragging, uploadProgress, fileDropExtension, handleDrop, handleDragOver, handleDragLeave };
}
