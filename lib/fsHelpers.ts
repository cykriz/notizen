import fs from 'fs/promises';
import path from 'path';
import { v4 as uuidv4 } from 'uuid';
import matter from 'gray-matter';
import { USERS_DATA_DIR, TRASH_DIR, TRASH_NOTES_DIR } from './constants';
import type { AUDIO_EXTENSIONS, VIDEO_EXTENSIONS } from './mediaTypes';
import { createKeyedLock } from './keyedLock';

export class NotFoundError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'NotFoundError';
  }
}

export function getNotesRoot(): string {
  const root = process.env.NOTES_ROOT;
  return root !== undefined && root !== '' ? root : path.join(process.cwd(), 'dev-notes');
}

export function userRootFor(username: string): string {
  return path.join(getNotesRoot(), USERS_DATA_DIR, username);
}

export function notesDir(root: string): string {
  return path.join(root, 'notes');
}

export function slugify(title: string): string {
  return title
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
}

export function buildSlug(title: string): string {
  const date = new Date().toISOString().slice(0, 10);
  const id = uuidv4().split('-')[0];
  return `${date}-${slugify(title)}-${id}`;
}

export function rebuildSlug(oldSlug: string, newTitle: string): string {
  const date = oldSlug.slice(0, 10);
  const shortId = oldSlug.slice(-8);
  return `${date}-${slugify(newTitle)}-${shortId}`;
}

export function noteDir(slug: string, root: string): string {
  return path.join(notesDir(root), slug);
}

export function noteMdPath(slug: string, root: string): string {
  return path.join(noteDir(slug, root), 'note.md');
}

export function attachmentsDir(slug: string, root: string): string {
  return path.join(noteDir(slug, root), 'attachments');
}

// Trash lives at {root}/.trash/ (sibling of notes/), so it is invisible to
// notesDir-based reads. Trashed notes keep the same {slug}/note.md structure.
export function trashDir(root: string): string {
  return path.join(root, TRASH_DIR);
}

export function trashNotesDir(root: string): string {
  return path.join(trashDir(root), TRASH_NOTES_DIR);
}

export function trashedNoteDir(slug: string, root: string): string {
  return path.join(trashNotesDir(root), slug);
}

export function trashedNoteMdPath(slug: string, root: string): string {
  return path.join(trashedNoteDir(slug, root), 'note.md');
}

// Specific MIME per audio/video extension. `satisfies Record<extension, string>`
// makes these maps fail to compile if AUDIO_EXTENSIONS/VIDEO_EXTENSIONS gain an
// entry without a MIME here — so the supported extensions stay single-sourced
// in lib/mediaTypes.ts while the concrete MIME values live next to the lookup.
const AUDIO_MIME = {
  '.m4a': 'audio/mp4',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
  '.flac': 'audio/flac',
  '.aac': 'audio/aac',
} satisfies Record<(typeof AUDIO_EXTENSIONS)[number], string>;

const VIDEO_MIME = {
  '.mp4': 'video/mp4',
  '.mov': 'video/quicktime',
  '.webm': 'video/webm',
} satisfies Record<(typeof VIDEO_EXTENSIONS)[number], string>;

export function guessMimeType(filename: string): string {
  const ext = path.extname(filename).toLowerCase();
  const map: Record<string, string> = {
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.gif': 'image/gif',
    '.webp': 'image/webp',
    '.svg': 'image/svg+xml',
    '.pdf': 'application/pdf',
    '.txt': 'text/plain',
    '.md': 'text/markdown',
    '.json': 'application/json',
    ...AUDIO_MIME,
    ...VIDEO_MIME,
  };
  return map[ext] ?? 'application/octet-stream';
}

export async function ensureDir(dir: string): Promise<void> {
  await fs.mkdir(dir, { recursive: true });
}

export async function readFrontmatterFile(
  mdPath: string,
): Promise<{ data: Record<string, unknown>; content: string } | null> {
  try {
    const raw = await fs.readFile(mdPath, 'utf-8');
    const parsed = matter(raw);
    return { data: parsed.data as Record<string, unknown>, content: parsed.content };
  } catch {
    return null;
  }
}

/** Frontmatter `tags`, defensively: anything that is not a string array is empty. */
export function parseTags(raw: unknown): string[] {
  return Array.isArray(raw) ? raw.filter((t): t is string => typeof t === 'string') : [];
}

/** Frontmatter `pinned`: only a literal `true` counts, so a missing key is false. */
export function parsePinned(raw: unknown): boolean {
  return raw === true;
}

export async function readNoteFrontmatter(
  slug: string,
  root: string,
): Promise<{ data: Record<string, unknown>; content: string } | null> {
  return await readFrontmatterFile(noteMdPath(slug, root));
}

// Per-note lock keyed by note id.
export const withNoteLock = createKeyedLock();

// Per-user todos lock keyed by root path. Ensures writes to the same todos.json
// run one at a time, without blocking other users.
export const withTodosLock = createKeyedLock();

export interface NoteEntry {
  slug: string;
  data: Record<string, unknown>;
  content: string;
}

/**
 * The one walk over a user's note folders: yields each readable note.md with its
 * parsed frontmatter and body. listNotes, listNotesWithContent and
 * findSlugByNoteId all iterate this instead of repeating the readdir loop.
 */
export async function* readNoteEntries(root: string): AsyncGenerator<NoteEntry> {
  await ensureDir(notesDir(root));
  const entries = await fs.readdir(notesDir(root), { withFileTypes: true });

  for (const dir of entries) {
    if (!dir.isDirectory()) {
      continue;
    }

    const parsed = await readNoteFrontmatter(dir.name, root);
    if (parsed !== null) {
      yield { slug: dir.name, ...parsed };
    }
  }
}

export async function findSlugByNoteId(noteId: string, root: string): Promise<string | null> {
  for await (const entry of readNoteEntries(root)) {
    if (entry.data.id === noteId) {
      return entry.slug;
    }
  }

  return null;
}

/** A note file's text. The body goes in as `{ content }`: a string is re-parsed by
 *  gray-matter, which would read a body starting with ---…--- as frontmatter. */
export function stringifyNoteFile(content: string, data: object): string {
  return matter.stringify({ content }, data);
}
