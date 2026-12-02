'use client';

import { createStoredChoiceStore } from '@/lib/storedChoiceStore';

// Array first, type derived from it — see app/(app)/viewStore.ts for the rationale.
const VIEWS = ['overview', 'trash'] as const;
export type TodosView = (typeof VIEWS)[number];

export const todosViewStore = createStoredChoiceStore<TodosView>('todos-sidebar-view', VIEWS, 'overview');
