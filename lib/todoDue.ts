import { z } from 'zod';
import { DISPLAY_TIME_ZONE } from './constants';
import type { Todo } from './types';

/** The one name of the field, in the dialog and in the sync-failure view. */
export const TODO_DUE_LABEL = 'Frist';

const DATE_LENGTH = 'YYYY-MM-DD'.length;

const DateOnly = z.iso.date();
const ZonedTimestamp = z.iso.datetime({ offset: true });
const LocalTimestamp = z.iso.datetime({ local: true });

// `en-CA` is the locale whose short date format already is `YYYY-MM-DD`.
const isoDayFormat = new Intl.DateTimeFormat('en-CA', {
  timeZone: DISPLAY_TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/** Today as `YYYY-MM-DD` in the zone formatDate renders in, not the device's. */
export function todayIso(now = new Date()): string {
  return isoDayFormat.format(now);
}

/**
 * The calendar day a stored `dueDate` means, or `null` when it cannot be read — the
 * API accepts any string. Everything that shows, edits or compares a deadline goes
 * through here, so those days cannot diverge.
 *
 * A timestamp without an offset keeps its written day: `new Date()` would read it in
 * the device's zone and give a different day per device.
 */
export function dueDay(raw: string): string | null {
  if (DateOnly.safeParse(raw).success) {
    return raw;
  }

  if (ZonedTimestamp.safeParse(raw).success) {
    return isoDayFormat.format(new Date(raw));
  }

  return LocalTimestamp.safeParse(raw).success ? raw.slice(0, DATE_LENGTH) : null;
}

/** Due today is not late. `today === null` (server and hydration render) never is. */
export function isOverdue(todo: Pick<Todo, 'completed' | 'dueDate'>, today: string | null): boolean {
  if (today === null || todo.completed || todo.dueDate === undefined) {
    return false;
  }

  const day = dueDay(todo.dueDate);
  return day !== null && day < today;
}
