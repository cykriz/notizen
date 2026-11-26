import { FAILED_SYNC_TAG, pathHasReservedSegment } from './constants';
import type { NoteSummary } from './types';

export interface TagNode {
  segment: string;
  fullPath: string;
  noteCount: number;
  children: TagNode[];
}

// Normalizes a user-entered folder/tag path: lowercases and trims each segment,
// drops empty segments. 'A//B/' -> 'a/b', ' x ' -> 'x', '/' -> ''.
export function normalizeTagPath(raw: string): string {
  return raw
    .split('/')
    .map((s) => s.trim().toLowerCase())
    .filter((s) => s !== '')
    .join('/');
}

// True when an ALREADY normalized path may be written onto a note as a tag: it has to
// carry at least one segment, and none of them may collide with a synthetic folder.
// Callers run normalizeTagPath first — the two belong together at every write site
// (TagInput, CreateTagFolderDialog, the palette's create row, the API-key writes in
// lib/apiScope.ts).
export const isCreatableTagPath = (path: string): boolean => path !== '' && !pathHasReservedSegment(path);

// Drops the last segment of a tag path — the parent folder.
// 'a/b/c' -> 'a/b', 'a' -> '' (root), '' -> ''.
export function parentTagPath(path: string): string {
  const parts = path.split('/');
  parts.pop();
  return parts.join('/');
}

// The last segment of a tag path — the folder's own name, without its parents.
// 'a/b/c' -> 'c', 'a' -> 'a', '' -> ''.
export function leafTagSegment(path: string): string {
  return path.split('/').pop() ?? '';
}

export interface TagAncestor {
  path: string;
  segment: string;
}

// Every folder above `path`, from the topmost level down to the direct parent —
// the breadcrumb's jump targets. Root is not included; it has no segment name and
// its label is a constant. 'a/b/c' -> [a, a/b], 'a' -> [], '' -> [].
export function ancestorTagPaths(path: string): TagAncestor[] {
  const parts = path.split('/').filter((s) => s !== '');
  return parts.slice(0, -1).map((segment, i) => ({
    path: parts.slice(0, i + 1).join('/'),
    segment,
  }));
}

export function buildTagTree(notes: NoteSummary[]): TagNode[] {
  const root: TagNode[] = [];

  for (const note of notes) {
    for (const tag of note.tags) {
      const segments = tag.split('/');
      let level = root;
      let path = '';

      for (const seg of segments) {
        path = path !== '' ? `${path}/${seg}` : seg;
        let node = level.find((n) => n.segment === seg);
        if (!node) {
          node = { segment: seg, fullPath: path, noteCount: 0, children: [] };
          level.push(node);
        }

        node.noteCount++;
        level = node.children;
      }
    }
  }

  return sortTree(root);
}

// Purely alphabetical, with no pre-sorting by "has sub-tags": every row of the
// tag navigation is a folder, whether it has sub-tags or not. Reordering by a
// property the list does not show would only be an unexplained deviation from the
// alphabet — and predictable positions are worth more here.
function sortTree(nodes: TagNode[]): TagNode[] {
  nodes.sort((a, b) => a.segment.localeCompare(b.segment));
  for (const n of nodes) {
    sortTree(n.children);
  }
  return nodes;
}

export function getChildNodes(tree: TagNode[], path: string): TagNode[] {
  if (path === '') {
    return tree;
  }

  const segments = path.split('/');
  let level = tree;
  for (const seg of segments) {
    const node = level.find((n) => n.segment === seg);
    if (!node) {
      return [];
    }

    level = node.children;
  }
  return level;
}

// Replaces the `from` folder tag with `targets` (reserved/synthetic targets like
// sync-fehler are dropped, never persisted), leaving all other tags untouched, and
// also strips the synthetic FAILED_SYNC_TAG. With from='' this is a pure add.
// Returns null if nothing changed. If every target is reserved, returns null so the
// op aborts (preserves the old moveNoteToFolder reserved-target behavior).
export function replaceFolderTag(tags: string[], from: string, targets: string[]): string[] | null {
  const cleanTargets = targets.filter((t) => !pathHasReservedSegment(t));
  if (targets.length > 0 && cleanTargets.length === 0) {
    return null;
  }

  const next = tags.filter((t) => t !== from && !cleanTargets.includes(t) && t !== FAILED_SYNC_TAG);
  next.push(...cleanTargets);
  const unchanged = next.length === tags.length && next.every((t) => tags.includes(t));
  return unchanged ? null : next;
}

// Computes the new tag list when a note is dragged from the `from` folder onto the
// `target` folder: drops the source folder tag and the synthetic sync-fehler tag,
// then adds the target. Returns null if nothing changed.
export function moveNoteToFolder(tags: string[], from: string, target: string): string[] | null {
  return replaceFolderTag(tags, from, [target]);
}

// True when `tag` is the folder `path` itself or lies anywhere below it.
export const isTagOnOrUnder = (tag: string, path: string): boolean => tag === path || tag.startsWith(`${path}/`);

// True when the sidebar lists the note inside folder `path` — root holds only untagged notes.
export const isNoteAtPath = (note: NoteSummary, path: string): boolean =>
  path === '' ? note.tags.length === 0 : note.tags.includes(path);

export function getNotesAtPath(notes: NoteSummary[], path: string): NoteSummary[] {
  return notes.filter((n) => isNoteAtPath(n, path));
}

// True when one of the note's tags is the folder `path` or lies below it. No root
// special case: callers decide what '' means (sidebar: everything; API scope: nothing).
export const isNoteUnderPath = (note: Pick<NoteSummary, 'tags'>, path: string): boolean =>
  note.tags.some((t) => isTagOnOrUnder(t, path));

export function getNotesUnderPath(notes: NoteSummary[], path: string): NoteSummary[] {
  if (path === '') {
    return notes;
  }

  return notes.filter((n) => isNoteUnderPath(n, path));
}

export function listAllTags(notes: NoteSummary[]): string[] {
  const tagSet = new Set<string>();
  for (const note of notes) {
    for (const tag of note.tags) {
      tagSet.add(tag);
    }
  }
  return [...tagSet].sort();
}

export interface TagPathEntry {
  path: string;
  noteCount: number;
}

export function listAllTagPaths(notes: NoteSummary[]): TagPathEntry[] {
  const tree = buildTagTree(notes);
  const result: TagPathEntry[] = [];

  function walk(nodes: TagNode[]) {
    for (const node of nodes) {
      result.push({ path: node.fullPath, noteCount: node.noteCount });
      walk(node.children);
    }
  }

  walk(tree);
  return result;
}
