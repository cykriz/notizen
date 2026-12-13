import { useEffect, type RefObject } from 'react';
import type { MarkdownEditorHandle } from '@/hooks/useMarkdownEditorHandle';
import { extractHeadings } from '@/lib/noteHeadings';
import { isOutlineWorthShowing, observeOverflow } from '@/hooks/useOutlineWorthShowing';

interface UseAutoShowOutlineOptions {
  noteId: string;
  initialContent: string;
  editorRef: RefObject<MarkdownEditorHandle | null>;
  setOutlineVisible: React.Dispatch<React.SetStateAction<boolean>>;
}

export function useAutoShowOutline({
  noteId,
  initialContent,
  editorRef,
  setOutlineVisible,
}: UseAutoShowOutlineOptions) {
  useEffect(() => {
    const headingCount = extractHeadings(initialContent).length;
    if (!isOutlineWorthShowing(headingCount, true)) {
      return; // no observers for notes that can never open the outline
    }

    const container = editorRef.current?.getScrollContainer();
    if (!container) {
      return;
    }

    // Opens once; a later manual close must stay closed, so only the first hit counts.
    let opened = false;
    return observeOverflow(container, (overflows) => {
      if (!opened && isOutlineWorthShowing(headingCount, overflows)) {
        opened = true;
        setOutlineVisible(true);
      }
    });
  }, [noteId, initialContent, editorRef, setOutlineVisible]);
}
