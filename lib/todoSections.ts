import { dueDay } from './todoDue';
import type { Todo } from './types';

/** The groups inside "Eingang". Derived from the deadline on every render, never stored. */
export const TODO_SECTION = {
  WEEK: 'week',
  MONTHS: 'months',
  LATER: 'later',
} as const;

export type TodoSectionKey = (typeof TODO_SECTION)[keyof typeof TODO_SECTION];

export const TODO_SECTION_LABEL: Record<TodoSectionKey, string> = {
  [TODO_SECTION.WEEK]: 'Diese Woche',
  [TODO_SECTION.MONTHS]: 'Nächste Monate',
  [TODO_SECTION.LATER]: 'Später',
};

/** Rolling on purpose: with a Sunday cut-off, Monday's todos would be hidden on Sunday. */
const WEEK_DAYS = 7;
const MONTHS_AHEAD = 6;

function weekLimit(day: string): string {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + WEEK_DAYS);
  return date.toISOString().slice(0, day.length);
}

/**
 * Only good as a limit for string comparison: it may name a day that does not exist,
 * like `2027-02-31`, which still sorts after every real day of that month.
 */
function monthsLimit(day: string): string {
  const [year, month, dayOfMonth] = day.split('-');
  const total = Number(year) * 12 + Number(month) - 1 + MONTHS_AHEAD;
  return `${String(Math.floor(total / 12))}-${String((total % 12) + 1).padStart(2, '0')}-${dayOfMonth}`;
}

/**
 * Which group a todo belongs to. Whatever has no usable deadline counts as this week, so
 * it stays visible — and so does everything while `today` is unknown (server and hydration).
 */
export function sectionOf(todo: Pick<Todo, 'dueDate'>, today: string | null): TodoSectionKey {
  const day = todo.dueDate === undefined ? null : dueDay(todo.dueDate);
  if (today === null || day === null || day <= weekLimit(today)) {
    return TODO_SECTION.WEEK;
  }

  return day <= monthsLimit(today) ? TODO_SECTION.MONTHS : TODO_SECTION.LATER;
}
