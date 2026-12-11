import { markdownLanguage } from '@codemirror/lang-markdown';
import type { NoteSummary } from './types';

// Wiki-style references `[[Title]]` / `[[Title|label]]`, as AI clients write them, turned
// into the app's only internal-link format `[label](/notes/<id>)`. Pure and client-safe:
// the picker (hooks/useNoteLinkPicker.ts) shares the link template, the API resolves
// key writes through lib/noteWikiLinksApi.ts.

type LinkTarget = Pick<NoteSummary, 'id' | 'title'>;

const WIKI_LINK = /\[\[([^[\]\n|]+)(?:\|([^[\]\n]+))?\]\]/g;

// Code, raw HTML, comments, embeds (`![[x]]`) and task markers stay byte-for-byte; the
// regions come from the same CommonMark/GFM parser the editor highlights with, so
// "code" means the same to both.
const SKIPPED_NODES = new Set([
  'FencedCode', 'CodeBlock', 'InlineCode', 'HTMLBlock', 'CommentBlock', 'Comment',
  'ProcessingInstructionBlock', 'Image', 'TaskMarker',
]);

function escapeLabel(label: string): string {
  return label.replace(/[\\[\]]/g, (c) => `\\${c}`);
}

/** The one canonical internal-link template. */
export function noteLinkMarkdown(note: LinkTarget, label: string = note.title): string {
  return `[${escapeLabel(label)}](/notes/${note.id})`;
}

function normalizeTitle(title: string): string {
  return title.trim().toLowerCase();
}

function skippedRanges(content: string): [number, number][] {
  const ranges: [number, number][] = [];
  markdownLanguage.parser.parse(content).iterate({
    enter(node) {
      // A real link (with URL) is already resolved; a bare `[x]` is how Lezer reads `[[x]]`.
      const isUrlLink = node.name === 'Link' && node.node.getChild('URL') !== null;
      if (SKIPPED_NODES.has(node.name) || isUrlLink) {
        ranges.push([node.from, node.to]);
        return false;
      }

      return undefined;
    },
  });
  return ranges;
}

/**
 * Replaces every `[[Title]]` whose title (trimmed, case-insensitive) names exactly one
 * of `notes`; unknown or ambiguous titles stay as written. Pass only the notes the
 * writer may see — uniqueness is counted among them.
 */
export function resolveWikiLinks(content: string, notes: LinkTarget[]): string {
  if (!content.includes('[[')) {
    return content;
  }

  const byTitle = new Map<string, LinkTarget | null>();
  for (const note of notes) {
    const key = normalizeTitle(note.title);
    byTitle.set(key, byTitle.has(key) ? null : note);
  }

  const ranges = skippedRanges(content);
  const isSkipped = (from: number, to: number) => ranges.some(([a, b]) => from < b && to > a);
  return content.replace(WIKI_LINK, (match: string, title: string, label: string | undefined, offset: number) => {
    const target = byTitle.get(normalizeTitle(title));
    if (!target || isSkipped(offset, offset + match.length)) {
      return match;
    }

    return noteLinkMarkdown(target, label?.trim() ?? target.title);
  });
}
