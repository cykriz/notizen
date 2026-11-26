import { parseTags, readNoteEntries } from './fsHelpers';
import type { NoteSummary } from './types';

export type NoteWithContent = Pick<NoteSummary, 'id' | 'title' | 'tags' | 'updatedAt'> & { content: string };

/**
 * Every note with its body in one pass over the note folders — the data source
 * for the API search (app/api/notes/search). Unlike listNotes it skips the
 * attachment scan, and unlike a getNote per id it does not re-walk the folders.
 */
export async function listNotesWithContent(root: string): Promise<NoteWithContent[]> {
  const notes: NoteWithContent[] = [];
  for await (const { data, content } of readNoteEntries(root)) {
    notes.push({
      id: String(data.id),
      title: String(data.title),
      tags: parseTags(data.tags),
      updatedAt: String(data.updatedAt),
      content,
    });
  }

  return notes;
}
