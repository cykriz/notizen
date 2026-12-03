import type { EditorView } from '@codemirror/view';
import { appendLinks } from './attachmentUpload';

/**
 * Inserts markdown links at the cursor, each on its own line. Shared by the
 * editor's paste upload (hooks/useFileDrop.ts) and insertOrAppendLinks below.
 */
export function insertLinksAtCursor(view: EditorView, links: string[]): void {
  if (links.length === 0) {
    return;
  }

  const pos = view.state.selection.main.head;
  const sep = pos > 0 && view.state.doc.sliceString(pos - 1, pos) !== '\n' ? '\n' : '';
  const insertion = `${sep}${links.join('\n')}\n`;
  view.dispatch({ changes: { from: pos, insert: insertion } });
}

/**
 * Edit mode (a view exists): at the cursor. Preview mode has no cursor, so the
 * links are appended to the end of the body.
 */
export function insertOrAppendLinks(
  view: EditorView | null,
  value: string,
  onChange: (v: string) => void,
  links: string[],
): void {
  if (view) {
    insertLinksAtCursor(view, links);
  } else {
    onChange(appendLinks(value, links));
  }
}
