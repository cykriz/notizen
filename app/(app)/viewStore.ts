'use client';

import { createStoredChoiceStore } from '@/lib/storedChoiceStore';

// The array is the source of the exported type, so both can never drift apart —
// and createStoredChoiceStore takes it as the allowlist for the persisted value.
const VIEWS = ['tags', 'all', 'trash'] as const;
export type SidebarView = (typeof VIEWS)[number];

export const viewStore = (() => {
  const base = createStoredChoiceStore<SidebarView>('notes-sidebar-view', VIEWS, 'tags');

  // Remembers the last non-trash view so toggling the trash off returns there.
  const initial = base.getSnapshot();
  let lastListView: SidebarView = initial === 'trash' ? 'tags' : initial;

  const set = (v: SidebarView) => {
    if (v !== 'trash') {
      lastListView = v;
    }

    base.set(v);
  };

  // Enter the trash from a notes view, or return to the previous notes view.
  const toggleTrash = () => {
    set(base.getSnapshot() === 'trash' ? lastListView : 'trash');
  };

  return { ...base, set, toggleTrash };
})();
