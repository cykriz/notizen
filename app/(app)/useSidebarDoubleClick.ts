'use client';

import { useCallback } from 'react';

// Everything a double click must not hijack: it belongs to the control under the cursor.
const INTERACTIVE =
  'a, button, input, textarea, select, label, [role="button"], [role="link"], [role="menuitem"], [role="checkbox"], [role="option"], [role="tab"], [role="treeitem"], [contenteditable="true"]';

/** Double click on empty sidebar space creates a note (AppSidebar). */
export function useSidebarDoubleClick(handleCreate: () => void) {
  return useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      const target = e.target instanceof Element ? e.target : null;
      if (!target || target.closest(INTERACTIVE)) {
        return;
      }

      // dblclick selects the word under the cursor — clear it so the new note opens with no stray selection
      window.getSelection()?.removeAllRanges();
      handleCreate();
    },
    [handleCreate],
  );
}
