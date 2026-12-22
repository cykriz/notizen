import { describe, expect, it } from 'bun:test';
import { dueDay, isOverdue, todayIso } from './todoDue';

describe('dueDay', () => {
  it('returns a date-only value unchanged', () => {
    expect(dueDay('2026-07-30')).toBe('2026-07-30');
  });

  it('turns a zoned timestamp into the Berlin day', () => {
    expect(dueDay('2026-01-15T23:30:00Z')).toBe('2026-01-16');
    expect(dueDay('2026-08-01T20:00:00-04:00')).toBe('2026-08-02');
    expect(dueDay('2026-01-15T12:00:00.000Z')).toBe('2026-01-15');
  });

  it('keeps the written day of a timestamp without an offset', () => {
    expect(dueDay('2026-01-15T23:30:00')).toBe('2026-01-15');
    expect(dueDay('2026-01-15T00:10')).toBe('2026-01-15');
  });

  it('rejects anything that is not a real date', () => {
    for (const raw of ['', 'morgen', '15.01.2026', '2026-02-30', '2026-02-30T10:00:00Z']) {
      expect(dueDay(raw)).toBeNull();
    }
  });
});

describe('todayIso', () => {
  it('decides the day in Berlin', () => {
    expect(todayIso(new Date('2026-08-01T21:59:00Z'))).toBe('2026-08-01');
    expect(todayIso(new Date('2026-08-01T22:00:00Z'))).toBe('2026-08-02');
  });
});

describe('isOverdue', () => {
  const today = '2026-08-01';
  const open = (dueDate?: string) => ({ completed: false, dueDate });

  it('is late only after the day has passed', () => {
    expect(isOverdue(open('2026-07-31'), today)).toBe(true);
    expect(isOverdue(open('2025-12-31'), today)).toBe(true);
    expect(isOverdue(open(today), today)).toBe(false);
    expect(isOverdue(open('2026-08-02'), today)).toBe(false);
  });

  it('is never late when completed, without a readable deadline, or before the clock is known', () => {
    expect(isOverdue({ completed: true, dueDate: '2026-07-31' }, today)).toBe(false);
    expect(isOverdue(open(), today)).toBe(false);
    expect(isOverdue(open('gestern'), today)).toBe(false);
    expect(isOverdue(open('2026-07-31'), null)).toBe(false);
  });
});
