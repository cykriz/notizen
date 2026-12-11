import type { ApiSession } from './auth';
import { AUTH_VIA } from './apiKeyConstants';
import { filterNotesForCtx } from './apiScope';
import { listNotes } from './fsNotes';
import { resolveWikiLinks } from './noteWikiLinks';

/**
 * The single decision for API writes: a key write gets its `[[Title]]` references
 * resolved against the notes in the key's scope only, so a title outside it neither
 * resolves nor blocks one as a duplicate. App (cookie) writes stay untouched — their
 * links come from the picker, and saved editor text never shifts under the cursor.
 */
export async function resolveWikiLinksForSession<T extends { content?: string }>(
  session: Pick<ApiSession, 'root' | 'via'>,
  body: T,
): Promise<T> {
  const { content } = body;
  if (content === undefined || session.via !== AUTH_VIA.API_KEY || !content.includes('[[')) {
    return body;
  }

  return { ...body, content: resolveWikiLinks(content, filterNotesForCtx(session, await listNotes(session.root))) };
}
