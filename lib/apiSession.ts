import type { ApiSession } from './auth';
import { AUTH_VIA } from './apiKeyConstants';
import { getApiTagScope, isNoteInScope } from './apiScope';
import { NotFoundError } from './fsHelpers';
import { getNote } from './fsNotes';
import { listTrashedNotes } from './fsTrash';
import type { Note } from './types';

// The scope check of the `{id}` note routes. route() (lib/apiRoute.ts) runs it for
// every contract with `scopedNote`, right after authentication and BEFORE the body
// is read or the handler runs — notably before findConflict, whose 409 body carries
// the full note. Out of scope and not found answer the same 404, so a key cannot
// probe for foreign ids. A cookie session passes unchanged: no extra load, no check.

export interface NoteSession extends ApiSession {
  // Loaded for key requests only (needed for the check anyway); handlers reuse it.
  note?: Note;
}

export async function scopeNoteSession(session: ApiSession, noteId: string): Promise<NoteSession> {
  if (session.via === AUTH_VIA.COOKIE) {
    return session;
  }

  const note = await getNote(noteId, session.root);
  if (note === null || !isNoteInScope(note, getApiTagScope())) {
    throw new NotFoundError(`Note not found: ${noteId}`);
  }

  return { ...session, note };
}

export async function scopeTrashedNoteSession(session: ApiSession, noteId: string): Promise<ApiSession> {
  if (session.via === AUTH_VIA.COOKIE) {
    return session;
  }

  const trashedNote = (await listTrashedNotes(session.root)).find((n) => n.id === noteId);
  if (trashedNote === undefined || !isNoteInScope(trashedNote, getApiTagScope())) {
    throw new NotFoundError(`Trashed note not found: ${noteId}`);
  }

  return session;
}
