import { type NextRequest, NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { getNote, updateNote } from '@/lib/fsNotes';
import { moveNoteToTrash } from '@/lib/fsTrash';
import { checkConflict, errorResponse, formatZodError, idempotentDelete } from '@/lib/apiHelpers';
import { AUTH_VIA } from '@/lib/apiKeyConstants';
import { UpdateNoteSchema } from '@/lib/apiSchemas';
import { scopeNoteInput } from '@/lib/apiScope';
import { getNoteSession } from '@/lib/apiSession';

interface RouteParams {
  params: Promise<{ id: string }>;
}

// Every handler takes `root` only from getNoteSession: for an API-key request the
// tag scope is checked before anything else (see lib/apiSession.ts).

export async function GET(_request: NextRequest, { params }: RouteParams) {
  try {
    const { id } = await params;
    const session = await getNoteSession(id);
    const note = session.note ?? (await getNote(id, session.root));

    if (!note) {
      return NextResponse.json({ error: 'Note not found' }, { status: 404 });
    }

    return NextResponse.json(note);
  } catch (err) {
    return errorResponse(err);
  }
}

export async function PUT(request: NextRequest, { params }: RouteParams) {
  try {
    const { id } = await params;
    const session = await getNoteSession(id);
    const body: unknown = await request.json();
    const parsed = UpdateNoteSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json({ error: formatZodError(parsed.error) }, { status: 400 });
    }

    const { note: loaded, root } = session;
    const conflict = await checkConflict(request, () => (loaded ? Promise.resolve(loaded) : getNote(id, root)));

    if (conflict) {
      return conflict;
    }

    const input = scopeNoteInput(session, parsed.data, { isCreate: false });
    const note = await updateNote(id, input, root);
    revalidatePath('/notes');
    revalidatePath(`/notes/${id}`);
    return NextResponse.json(note);
  } catch (err) {
    return errorResponse(err);
  }
}

export async function DELETE(_request: NextRequest, { params }: RouteParams) {
  try {
    const { id } = await params;
    const session = await getNoteSession(id);
    // Move to trash instead of hard-deleting. The share stays intact (a trashed
    // note resolves to null, so its share page shows a fallback); it is only
    // revoked on permanent delete / empty trash. With the API key an unknown or
    // already trashed id is a 404 (getNoteSession), never the idempotent success.
    if (session.via === AUTH_VIA.API_KEY) {
      await moveNoteToTrash(id, session.root);
      revalidatePath('/notes');
      return NextResponse.json({ success: true });
    }

    const response = await idempotentDelete(() => moveNoteToTrash(id, session.root));
    revalidatePath('/notes');
    return response;
  } catch (err) {
    return errorResponse(err);
  }
}
