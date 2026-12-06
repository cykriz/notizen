import { describe, expect, test } from 'bun:test';

import { ApiNoteExcerptSchema } from './entitySchemas';
import { noteExcerpt, noteSection } from './noteSection';

const NOTE = [
  '# Projekt',
  'Intro',
  '## Plan',
  'Schritt 1',
  '### Detail',
  'mehr',
  '```',
  '## kein Heading im Code',
  '```',
  '## **Offen**',
  'Fragen',
  '# Anhang',
  'Ende',
].join('\n');

describe('noteSection', () => {
  test('runs to the next heading of the same or a higher level, sub-headings included', () => {
    expect(noteSection(NOTE, 'Plan')).toBe(['## Plan', 'Schritt 1', '### Detail', 'mehr', '```', '## kein Heading im Code', '```'].join('\n'));
  });

  test('matches case-insensitively and without Markdown emphasis', () => {
    expect(noteSection(NOTE, 'offen')).toBe('## **Offen**\nFragen');
  });

  test('a top-level section ends at the next top-level heading; the last one at the end', () => {
    expect(noteSection(NOTE, 'Anhang')).toBe('# Anhang\nEnde');
    expect(noteSection(NOTE, 'Projekt')?.endsWith('Fragen')).toBe(true);
  });

  test('a heading inside a code fence is not a section; an unknown one is null', () => {
    expect(noteSection(NOTE, 'kein Heading im Code')).toBeNull();
    expect(noteSection(NOTE, 'Nope')).toBeNull();
  });
});

describe('noteExcerpt', () => {
  test('head cuts the body; truncated says whether anything was left out', () => {
    expect(noteExcerpt(NOTE, { head: 9 })).toEqual({ excerpt: '# Projekt', truncated: true });
    expect(noteExcerpt('kurz', { head: 100 })).toEqual({ excerpt: 'kurz', truncated: false });
  });

  test('section first, then head', () => {
    expect(noteExcerpt(NOTE, { section: 'Plan', head: 7 })).toEqual({ excerpt: '## Plan', truncated: true });
  });

  test('a section reaching the end of the note is not truncated', () => {
    expect(noteExcerpt('# Alles\nText\n\n', { section: 'Alles' })).toEqual({ excerpt: '# Alles\nText', truncated: false });
  });

  test('the query may carry the same markup as the heading', () => {
    expect(noteSection(NOTE, '**Offen**')).toBe('## **Offen**\nFragen');
  });

  test('an unknown section is null', () => {
    expect(noteExcerpt(NOTE, { section: 'Nope' })).toBeNull();
  });
});

describe('ApiNoteExcerptSchema', () => {
  const excerpt = {
    id: 'n', slug: 's', title: 't', createdAt: 'c', updatedAt: 'u', attachmentCount: 0, tags: [], pinned: false,
    attachments: [], excerpt: 'x', truncated: true,
  };

  test('has no content field, so the excerpt cannot be PUT back as the body', () => {
    expect(ApiNoteExcerptSchema.safeParse(excerpt).success).toBe(true);
    expect(ApiNoteExcerptSchema.safeParse({ ...excerpt, content: 'x' }).success).toBe(false);
  });
});
