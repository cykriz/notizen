'use client';

import { Fragment } from 'react';
import { cn } from '@/lib/utils';
import { TodoCard } from './TodoCard';
import { TODO_DROP_MARKER } from './todoColumnStyles';
import type { NoteSummary } from '@/lib/types';
import type { Todo } from '@/lib/fsTodos';

/** What every card list on the board needs, whichever column or section it is in. */
export interface TodoCardListProps {
  todos: Todo[];
  notes: NoteSummary[];
  /** Ids whose sync has permanently failed — rendered as a badge on the card. */
  failedIds: ReadonlySet<string>;
  onEdit: (todo: Todo) => void;
  /** The todo currently being dragged, board-wide. */
  draggingId: string | null;
  onDraggingChange: (id: string | null) => void;
}

interface TodoCardRowsProps extends TodoCardListProps {
  /** Whether the marker above this id is lit; `null` is the slot below the last card. */
  marks?: (id: string | null) => boolean;
  /** Only set while the list is manually ordered. */
  onDropBefore?: (id: string | null) => void;
}

export function TodoCardRows({
  todos, notes, failedIds, onEdit, draggingId, onDraggingChange, marks, onDropBefore,
}: TodoCardRowsProps) {
  const isLit = (id: string | null) => marks?.(id) ?? false;

  return (
    <>
      {todos.map((t, i) => (
        <Fragment key={t.id}>
          <div className={cn(TODO_DROP_MARKER, { 'bg-primary': isLit(t.id) })} />
          <TodoCard
            todo={t}
            onEdit={onEdit}
            notes={notes}
            syncFailed={failedIds.has(t.id)}
            nextId={todos[i + 1]?.id ?? null}
            onDropBefore={onDropBefore}
            isDragging={draggingId === t.id}
            onDraggingChange={onDraggingChange}
          />
        </Fragment>
      ))}
      {/* The bottom slot. Unconditional, so a drag into an EMPTY Eingang also gets an
          insertion point. */}
      <div className={cn(TODO_DROP_MARKER, { 'bg-primary': isLit(null) })} />
    </>
  );
}
