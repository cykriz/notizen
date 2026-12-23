import { describe, expect, it } from 'bun:test';
import { TODO_SECTION, sectionOf } from './todoSections';

const { WEEK, MONTHS, LATER } = TODO_SECTION;

describe('sectionOf', () => {
  const today = '2026-12-23';

  it('keeps everything without a usable deadline in view', () => {
    for (const dueDate of [undefined, '', 'irgendwann']) {
      expect(sectionOf({ dueDate }, today)).toBe(WEEK);
    }
  });

  it('counts overdue, today and the next seven days as this week', () => {
    for (const dueDate of ['2020-01-15', today, '2026-12-30']) {
      expect(sectionOf({ dueDate }, today)).toBe(WEEK);
    }
    expect(sectionOf({ dueDate: '2026-12-31' }, today)).toBe(MONTHS);
  });

  it('shows Monday on the Sunday before, across the year change', () => {
    expect(sectionOf({ dueDate: '2028-01-03' }, '2028-01-02')).toBe(WEEK);
    expect(sectionOf({ dueDate: '2027-01-04' }, '2026-12-28')).toBe(WEEK);
    expect(sectionOf({ dueDate: '2027-01-05' }, '2026-12-28')).toBe(MONTHS);
  });

  it('ends the months group on the same day six months ahead', () => {
    expect(sectionOf({ dueDate: '2027-06-23' }, today)).toBe(MONTHS);
    expect(sectionOf({ dueDate: '2027-06-24' }, today)).toBe(LATER);
  });

  it('handles a target month that is shorter, and one in December', () => {
    expect(sectionOf({ dueDate: '2027-02-28' }, '2026-08-31')).toBe(MONTHS);
    expect(sectionOf({ dueDate: '2027-03-01' }, '2026-08-31')).toBe(LATER);
    expect(sectionOf({ dueDate: '2026-12-15' }, '2026-06-15')).toBe(MONTHS);
    expect(sectionOf({ dueDate: '2026-12-16' }, '2026-06-15')).toBe(LATER);
  });

  it('reads a timestamp as its Berlin day', () => {
    expect(sectionOf({ dueDate: '2026-12-30T23:30:00Z' }, today)).toBe(MONTHS);
  });

  it('hides nothing while the day is unknown', () => {
    expect(sectionOf({ dueDate: '2099-01-15' }, null)).toBe(WEEK);
  });
});
