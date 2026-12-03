import { useImperativeHandle, type Ref, type RefObject } from 'react';
import { openSearchPanel } from '@codemirror/search';
import { EditorView } from '@codemirror/view';

import { insertOrAppendLinks } from '@/lib/editorInsert';

export interface MarkdownEditorHandle {
  scrollToLine: (line: number) => void;
  focus: () => void;
  openSearch: () => void;
  getScrollContainer: () => HTMLElement | null;
  // At the cursor in edit mode, appended in preview (lib/editorInsert.ts).
  insertLink: (link: string) => void;
}

interface UseMarkdownEditorHandleOptions {
  getView: () => EditorView | null;
  wrapperRef: RefObject<HTMLDivElement | null>;
  previewScrollRef: RefObject<HTMLDivElement | null>;
  valueRef: RefObject<string>;
  onChangeRef: RefObject<(v: string) => void>;
}

// The imperative API of components/MarkdownEditor.tsx, kept out of the
// component so it stays within the file line cap.
export function useMarkdownEditorHandle(
  ref: Ref<MarkdownEditorHandle>,
  { getView, wrapperRef, previewScrollRef, valueRef, onChangeRef }: UseMarkdownEditorHandleOptions,
) {
  useImperativeHandle(
    ref,
    () => ({
      scrollToLine(line: number) {
        const view = getView();
        if (view) {
          const doc = view.state.doc;
          const lineObj = doc.line(Math.min(line + 1, doc.lines));
          view.dispatch({
            selection: { anchor: lineObj.from },
            effects: EditorView.scrollIntoView(lineObj.from, { y: 'center' }),
          });
          view.focus();
          return;
        }

        const previewEl = wrapperRef.current?.querySelector('.wmde-markdown');
        if (!previewEl) {
          return;
        }

        const headingCount = valueRef.current
          .split('\n')
          .slice(0, line)
          .filter((l) => /^#{1,6}\s+/.test(l)).length;
        const headings = previewEl.querySelectorAll('h1,h2,h3,h4,h5,h6');
        if (headingCount < headings.length) {
          headings[headingCount].scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      },
      focus() {
        getView()?.focus();
      },
      openSearch() {
        const v = getView();
        if (v) {
          openSearchPanel(v);
        }
      },
      getScrollContainer() {
        return getView()?.scrollDOM ?? previewScrollRef.current;
      },
      insertLink(link: string) {
        const view = getView();
        insertOrAppendLinks(view, valueRef.current, onChangeRef.current, [link]);
        view?.focus();
      },
    }),
    [getView, wrapperRef, previewScrollRef, valueRef, onChangeRef],
  );
}
