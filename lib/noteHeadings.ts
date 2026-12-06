// Heading scan of a note's Markdown, fence-aware: shared by the outline (components/
// NoteOutline.tsx), the editor/share view and the API's section filter
// (lib/noteSection.ts). Plain module, so server code can import it too.

export interface HeadingItem {
  level: number;
  text: string;
  line: number;
}

/** Drops inline Markdown markup from heading text — the outline label and the API's section match. */
export function stripHeadingMarkup(text: string): string {
  return text.replace(/[*_`~[\]]/g, '');
}

export function extractHeadings(markdown: string): HeadingItem[] {
  const lines = markdown.split('\n');
  const headings: HeadingItem[] = [];
  let fence: string | null = null;

  for (let i = 0; i < lines.length; i++) {
    const fenceMatch = /^(```+|~~~+)/.exec(lines[i]);
    if (fenceMatch) {
      const marker = fenceMatch[1];
      if (fence === null) {
        fence = marker[0];
      } else if (marker.startsWith(fence)) {
        fence = null;
      }

      continue;
    }

    if (fence !== null) {
      continue;
    }

    const match = /^(#{1,6})\s+(.+)$/.exec(lines[i]);
    if (match) {
      headings.push({
        level: match[1].length,
        text: stripHeadingMarkup(match[2]),
        line: i,
      });
    }
  }

  return headings;
}
