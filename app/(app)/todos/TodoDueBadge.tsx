'use client';

import { Calendar } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { useToday } from '@/hooks/useToday';
import { TODO_DUE_LABEL, dueDay, isOverdue } from '@/lib/todoDue';
import { formatDate } from '@/lib/utils';
import { TODO_CARD_BADGE } from './todoColumnStyles';
import type { Todo } from '@/lib/fsTodos';

interface DueBadgeProps {
  dueDate: string;
  completed: boolean;
}

function DueBadge({ dueDate, completed }: DueBadgeProps) {
  const overdue = isOverdue({ dueDate, completed }, useToday());
  const day = dueDay(dueDate);

  return (
    <Badge variant={overdue ? 'destructive' : 'secondary'} className={TODO_CARD_BADGE}>
      <Calendar />
      {/* In words too: the sync-failed badge beside it is red as well. */}
      {overdue && 'Überfällig: '}
      {day === null ? `${TODO_DUE_LABEL} unlesbar` : formatDate(day)}
    </Badge>
  );
}

/** Split from DueBadge so a card without a deadline does not subscribe to the clock. */
export function TodoDueBadge({ todo: { dueDate, completed } }: { todo: Todo }) {
  return dueDate === undefined || dueDate === '' ? null : <DueBadge dueDate={dueDate} completed={completed} />;
}
