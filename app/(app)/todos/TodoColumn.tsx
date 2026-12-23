'use client';

import { memo, useMemo, useState } from 'react';
import { ListFilter, Pencil, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { cn } from '@/lib/utils';
import { InboxLaterSection } from './InboxLaterSection';
import { TodoCardRows, type TodoCardListProps } from './TodoCardRows';
import { useTodoColumnDrop } from './useTodoColumnDrop';
import { useData } from '../dataContext';
import { useToday } from '@/hooks/useToday';
import { INBOX_SORT_HINT, INBOX_SORT_THRESHOLD } from '@/lib/constants';
import {
  ADD_DETAILED_LABEL,
  CLEAR_DONE_LABEL,
  DO_FULL_PLACEHOLDER,
  TODO_COLUMN,
  canEnterDo,
  quadrantOf,
} from '@/lib/todoColumns';
import { inboxRankFor, inboxSections } from '@/lib/todoOrder';
import { TODO_SECTION, TODO_SECTION_LABEL } from '@/lib/todoSections';
import type { TodoColumnKey } from '@/lib/types';
import type { TodoColumnCardMeta } from './todoColumnStyles';

const LATER_SECTIONS = [TODO_SECTION.MONTHS, TODO_SECTION.LATER];

interface TodoColumnProps extends TodoCardListProps {
  meta: TodoColumnCardMeta;
  onAdd: (column: TodoColumnKey, title?: string) => void;
}

export const TodoColumn = memo(function TodoColumn({
  meta,
  onAdd,
  ...list
}: TodoColumnProps) {
  const { todos, draggingId } = list;
  const { todos: allTodos, createTodo, updateTodo, deleteTodo } = useData();
  const isDone = meta.key === TODO_COLUMN.DONE;
  // Here and not deeper: a closed section unmounts its content, and the clock with it.
  const today = useToday();
  const sections = useMemo(
    () => (meta.key === TODO_COLUMN.INBOX ? inboxSections(todos, today) : null),
    [meta.key, todos, today],
  );
  const rows = sections?.[TODO_SECTION.WEEK] ?? todos;
  const hasLater = rows.length < todos.length;
  // Only this week's rows: the groups further out sort themselves.
  const showSortHint = sections !== null && rows.length >= INBOX_SORT_THRESHOLD;
  // Blocked only for the Erledigen column, and only for todos not already in it.
  const blocked = meta.key === TODO_COLUMN.DO && !canEnterDo(allTodos);
  const [inputValue, setInputValue] = useState('');

  const { marks, isDragTarget, onDropBefore, sortable, columnProps } = useTodoColumnDrop({
    columnKey: meta.key,
    allTodos,
    blocked,
    draggingId,
    today,
    updateTodo,
  });

  const handleQuickAdd = () => {
    const trimmed = inputValue.trim();
    if (trimmed === '' || blocked) {
      return;
    }

    setInputValue('');
    const quadrant = quadrantOf(meta.key);
    // Bottom of Eingang, right above this input, and it stays there.
    void createTodo({ title: trimmed, quadrant, ...inboxRankFor(quadrant, allTodos) }).catch(console.error);
  };

  const handleEditClick = () => {
    const title = inputValue.trim();
    setInputValue('');
    onAdd(meta.key, title !== '' ? title : undefined);
  };

  const handleClearDone = () => {
    for (const t of todos) {
      void deleteTodo(t.id).catch(console.error);
    }
  };

  return (
    <Card
      className={cn('flex flex-col min-h-0 overflow-hidden gap-0 py-0 bg-card/50', {
        'ring-2 ring-primary/50': isDragTarget && !blocked,
        'ring-2 ring-destructive': isDragTarget && blocked,
      })}
      {...columnProps}
    >
      {/* `flex` instead of `flex-row`: CardHeader brings `grid` along, and twMerge clears
          that only through the same class group (display) — `flex-row` alone would stay
          inert on a grid and the counter would land on a second row. The base's grid
          remnants (`auto-rows-min`, `grid-rows-*`, `has-data-[slot=card-action]:grid-cols-*`) survive the
          merge and stay inert here without consequence — no caller can remove them. */}
      <CardHeader className={cn('flex items-center gap-2 py-2.5 px-3', meta.colorClass)}>
        <div className="flex md:flex-col items-baseline gap-2 md:gap-0 min-w-0">
          <CardTitle className={cn('flex items-baseline gap-1.5 text-sm font-semibold min-w-0', meta.headerClass)}>
            <span aria-hidden="true">{meta.icon}</span>
            <span className="truncate min-w-0">{meta.label}</span>
            {meta.limit !== undefined && <span className="shrink-0 font-normal opacity-75">(max. {meta.limit})</span>}
          </CardTitle>
          <p className={cn('text-xs opacity-75 truncate min-w-0', meta.headerClass)}>{meta.description}</p>
        </div>
        <div className="ml-auto flex shrink-0 items-center gap-1.5">
          {showSortHint && (
            <span className="flex items-center gap-1 rounded-full bg-primary/10 px-1.5 py-0.5 text-xs font-medium text-primary">
              <ListFilter className="h-3 w-3" />
              {INBOX_SORT_HINT}
            </span>
          )}
          {isDone && todos.length > 0 && (
            <Button
              size="xs"
              variant="ghost"
              className={cn('gap-1 px-1.5', meta.headerClass)}
              onClick={handleClearDone}
            >
              <Trash2 className="h-3 w-3" />
              {todos.length} {CLEAR_DONE_LABEL}
            </Button>
          )}
          {!isDone && todos.length > 0 && (
            <span className={cn('text-xs font-medium tabular-nums opacity-75', meta.headerClass)}>{todos.length}</span>
          )}
        </div>
      </CardHeader>
      <CardContent
        className="flex-1 overflow-y-auto mx-2 md:p-1.5 md:px-0"
        // Only the space below the list, never a card or marker: those are children,
        // and their own dragover already reported the position.
        onDragOver={(e) => {
          if (sortable && e.target === e.currentTarget) {
            e.preventDefault();
            onDropBefore(null);
          }
        }}
      >
        {hasLater && (
          <p className="flex px-2.5 pt-1 text-xs font-medium text-muted-foreground">
            <span>{TODO_SECTION_LABEL[TODO_SECTION.WEEK]}</span>
            <span className="ml-auto tabular-nums">{rows.length}</span>
          </p>
        )}
        {rows.length === 0 && <p className="py-4 text-center text-xs text-muted-foreground">Keine Aufgaben</p>}
        <TodoCardRows {...list} todos={rows} marks={marks} onDropBefore={sortable ? onDropBefore : undefined} />
        {sections !== null && LATER_SECTIONS.map((key) => (
          <InboxLaterSection key={key} section={key} {...list} todos={sections[key]} />
        ))}
      </CardContent>
      {!isDone && (
        <div className="flex items-center gap-1 border-t px-2 py-1">
          <Input
            value={inputValue}
            disabled={blocked}
            onChange={(e) => {
              setInputValue(e.target.value);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                handleQuickAdd();
              }
            }}
            placeholder={blocked ? DO_FULL_PLACEHOLDER : 'Neue Aufgabe…'}
            className="h-7 border-0 shadow-none bg-transparent focus-visible:ring-0 focus-visible:border-0 px-1"
          />
          <Button
            size="icon-xs"
            variant="ghost"
            className="shrink-0 text-muted-foreground"
            aria-label={ADD_DETAILED_LABEL}
            disabled={blocked}
            onClick={handleEditClick}
          >
            <Pencil className="h-3.5 w-3.5" />
          </Button>
        </div>
      )}
    </Card>
  );
});
