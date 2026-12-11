import { describe, expect, test } from 'bun:test';
import { noteLinkMarkdown, resolveWikiLinks } from './noteWikiLinks';

const NOTES = [
  { id: 'a1', title: 'Acme: Full-Stack Role / Engineer (Notes)' },
  { id: 'b2', title: 'Projekt' },
  { id: 'c3', title: 'Twin' },
  { id: 'd4', title: 'twin ' },
];

describe('resolveWikiLinks', () => {
  test('resolves a unique title, keeping punctuation in it', () => {
    expect(resolveWikiLinks('see [[Acme: Full-Stack Role / Engineer (Notes)]]', NOTES))
      .toBe('see [Acme: Full-Stack Role / Engineer (Notes)](/notes/a1)');
  });

  test('matches case-insensitively and trimmed, and uses the alias as label', () => {
    expect(resolveWikiLinks('[[ projekt |the project]]', NOTES)).toBe('[the project](/notes/b2)');
    expect(resolveWikiLinks('[[PROJEKT]]', NOTES)).toBe('[Projekt](/notes/b2)');
  });

  test('leaves unknown and ambiguous titles as written', () => {
    expect(resolveWikiLinks('[[Nope]] and [[Twin]]', NOTES)).toBe('[[Nope]] and [[Twin]]');
  });

  test('leaves code, HTML and task markers untouched', () => {
    const md = [
      '`[[Projekt]]` and ``[[Projekt]]``',
      '```',
      '[[Projekt]]',
      '```',
      '',
      '    [[Projekt]]',
      '',
      '- item',
      '  ```',
      '  [[Projekt]]',
      '  ```',
      '',
      '![[Projekt]] <!-- [[Projekt]] -->',
      '',
      '<div>',
      '[[Projekt]]',
      '</div>',
      '',
    ].join('\n');
    expect(resolveWikiLinks(md, NOTES)).toBe(md);
  });

  test('resolves inside a task item but keeps the checkbox', () => {
    expect(resolveWikiLinks('- [ ] read [[Projekt]]', NOTES)).toBe('- [ ] read [Projekt](/notes/b2)');
  });

  test('leaves existing links untouched', () => {
    const md = '[Projekt](/notes/b2)';
    expect(resolveWikiLinks(md, NOTES)).toBe(md);
  });

  test('escapes brackets in the label', () => {
    expect(noteLinkMarkdown({ id: 'e5', title: 'a [b] c' })).toBe('[a \\[b\\] c](/notes/e5)');
    expect(noteLinkMarkdown({ id: 'e5', title: 'ends \\' })).toBe('[ends \\\\](/notes/e5)');
  });
});
