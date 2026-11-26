import { type NextRequest, NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { listNotes, createNote } from '@/lib/fsNotes';
import { getApiSession } from '@/lib/auth';
import { errorResponse, formatZodError } from '@/lib/apiHelpers';
import { CreateNoteSchema } from '@/lib/apiSchemas';
import { filterNotesForCtx, scopeNoteInput } from '@/lib/apiScope';

export async function GET() {
  try {
    const session = await getApiSession();
    const notes = await listNotes(session.root);
    return NextResponse.json(filterNotesForCtx(session, notes));
  } catch (err) {
    return errorResponse(err);
  }
}

export async function POST(request: NextRequest) {
  try {
    const session = await getApiSession();
    const body: unknown = await request.json();
    const parsed = CreateNoteSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: formatZodError(parsed.error) },
        { status: 400 }
      );
    }

    const input = scopeNoteInput(session, parsed.data, { isCreate: true });
    const note = await createNote(input, session.root);
    revalidatePath('/notes');
    return NextResponse.json(note, { status: 201 });
  } catch (err) {
    return errorResponse(err);
  }
}
