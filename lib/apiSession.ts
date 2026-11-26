import { getApiSession, type ApiSession } from './auth';
import { AUTH_VIA } from './apiKeyConstants';
import { getApiTagScope, isNoteInScope } from './apiScope';
import { NotFoundError } from './fsHelpers';
import { getNote } from './fsNotes';
import { listTrashedNotes } from './fsTrash';
import type { Note } from './types';

// Session helpers for the `{id}` note routes of the API-key surface. Handlers
// take their `root` ONLY from here, so for a key request the scope check runs
// before anything else — notably before checkConflict, whose 409 body carries
// the full note. Out of scope and not found answer the same 404, so a key
// cannot probe for foreign ids. The cookie path stays exactly as before: no
// extra load, no check.

export interface NoteSession extends ApiSession {
  // Loaded for key requests only (needed for the check anyway); handlers reuse it.
  note?: Note;
}

export async function getNoteSession(noteId: string): Promise<NoteSession> {
  const session = await getApiSession();
  if (session.via === AUTH_VIA.COOKIE) {
    return session;
  }

  const note = await getNote(noteId, session.root);
  if (note === null || !isNoteInScope(note, getApiTagScope())) {
    throw new NotFoundError(`Note not found: ${noteId}`);
  }

  return { ...session, note };
}

export async function getTrashedNoteSession(noteId: string): Promise<ApiSession> {
  const session = await getApiSession();
  if (session.via === AUTH_VIA.COOKIE) {
    return session;
  }

  const trashedNote = (await listTrashedNotes(session.root)).find((n) => n.id === noteId);
  if (trashedNote === undefined || !isNoteInScope(trashedNote, getApiTagScope())) {
    throw new NotFoundError(`Trashed note not found: ${noteId}`);
  }

  return session;
}
