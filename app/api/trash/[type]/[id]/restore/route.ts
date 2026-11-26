import { type NextRequest, NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { getApiSession } from '@/lib/auth';
import { getTrashedNoteSession } from '@/lib/apiSession';
import { errorResponse, invalidTrashTypeResponse, isTrashItemType } from '@/lib/apiHelpers';
import { SYNC_ENTITY } from '@/lib/constants';
import { restoreNoteFromTrash } from '@/lib/fsTrash';
import { restoreTodo } from '@/lib/fsTodos';

interface RouteParams {
  params: Promise<{ type: string; id: string }>;
}

// POST: restore a single trashed item back to the active list.
export async function POST(_request: NextRequest, { params }: RouteParams) {
  try {
    const { type, id } = await params;
    if (!isTrashItemType(type)) {
      return invalidTrashTypeResponse();
    }

    // Branch first: for a note, getTrashedNoteSession is the only source of `root`,
    // so a key request is scope-checked before the restore runs.
    if (type === SYNC_ENTITY.NOTE) {
      const { root } = await getTrashedNoteSession(id);
      await restoreNoteFromTrash(id, root);
      revalidatePath('/notes');
    } else {
      const { root } = await getApiSession();
      await restoreTodo(id, root);
      revalidatePath('/todos');
    }

    return NextResponse.json({ success: true });
  } catch (err) {
    return errorResponse(err);
  }
}
