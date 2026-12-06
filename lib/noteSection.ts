import { extractHeadings, stripHeadingMarkup } from './noteHeadings';

// The `head`/`section` read of GET /api/notes/{id}: part of a note body, so a client
// that needs one section or the start does not load the whole note.

interface NoteExcerptQuery {
  head?: number;
  section?: string;
}

// Heading texts arrive stripped already; the query gets the same stripping, so
// `**Plan**` and "plan" both find "## **Plan**".
const normalize = (text: string): string => text.trim().toLowerCase();

/**
 * The lines from the first heading whose text matches (case-insensitive) up to the
 * next heading of the same or a higher level; null when no heading matches.
 */
export function noteSection(content: string, heading: string): string | null {
  const headings = extractHeadings(content);
  const wanted = normalize(stripHeadingMarkup(heading));
  const index = headings.findIndex((h) => normalize(h.text) === wanted);
  if (index < 0) {
    return null;
  }

  const start = headings[index];
  const end = headings.slice(index + 1).find((h) => h.level <= start.level);
  const lines = content.split('\n');
  return lines.slice(start.line, end?.line ?? lines.length).join('\n').trimEnd();
}

/** Section first, then head. null = the section does not exist. */
export function noteExcerpt(content: string, query: NoteExcerptQuery): { excerpt: string; truncated: boolean } | null {
  const part = query.section === undefined ? content : noteSection(content, query.section);
  if (part === null) {
    return null;
  }

  const excerpt = query.head === undefined ? part : part.slice(0, query.head);
  // Against the trimmed body: a section reaching the end loses only trailing whitespace.
  return { excerpt, truncated: excerpt !== content.trimEnd() };
}
