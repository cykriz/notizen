import { type NextRequest, NextResponse } from 'next/server';
import { getApiSession } from '@/lib/auth';
import { errorResponse } from '@/lib/apiHelpers';
import { filterNotesForCtx } from '@/lib/apiScope';
import { listNotesWithContent } from '@/lib/fsNoteContent';
import { searchNotes } from '@/lib/noteSearch';
import { normalizeTagPath } from '@/lib/tagTree';

// GET ?q=&tag=&limit= — full-text search returning short hits, so an API client
// loads only the few notes it needs. The scope filter runs before the search.
export async function GET(request: NextRequest) {
  try {
    const session = await getApiSession();
    const params = request.nextUrl.searchParams;
    const query = (params.get('q') ?? '').trim();

    if (query === '') {
      return NextResponse.json({ error: 'Query parameter q is required' }, { status: 400 });
    }

    const limitParam = params.get('limit');
    const notes = filterNotesForCtx(session, await listNotesWithContent(session.root));
    const hits = searchNotes(notes, query, {
      tag: normalizeTagPath(params.get('tag') ?? ''),
      limit: limitParam === null ? undefined : Number(limitParam),
    });
    return NextResponse.json(hits);
  } catch (err) {
    return errorResponse(err);
  }
}
