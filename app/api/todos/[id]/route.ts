import { type NextRequest, NextResponse } from 'next/server';
import { revalidatePath } from 'next/cache';
import { getTodo, updateTodo, deleteTodo } from '@/lib/fsTodos';
import { getApiSession } from '@/lib/auth';
import { checkConflict, errorResponse, formatZodError, idempotentDelete } from '@/lib/apiHelpers';
import { UpdateTodoSchema } from '@/lib/apiSchemas';

interface RouteParams {
  params: Promise<{ id: string }>;
}

export async function GET(_request: NextRequest, { params }: RouteParams) {
  try {
    const { root } = await getApiSession();
    const { id } = await params;
    const todo = await getTodo(id, root);

    if (!todo) {
      return NextResponse.json({ error: 'Todo not found' }, { status: 404 });
    }

    return NextResponse.json(todo);
  } catch (err) {
    return errorResponse(err);
  }
}

export async function PUT(request: NextRequest, { params }: RouteParams) {
  try {
    const { root } = await getApiSession();
    const { id } = await params;
    const body: unknown = await request.json();
    const parsed = UpdateTodoSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json({ error: formatZodError(parsed.error) }, { status: 400 });
    }

    const conflict = await checkConflict(request, () => getTodo(id, root));

    if (conflict) {
      return conflict;
    }

    const todo = await updateTodo(id, parsed.data, root);
    revalidatePath('/todos');
    return NextResponse.json(todo);
  } catch (err) {
    return errorResponse(err);
  }
}

export async function DELETE(_request: NextRequest, { params }: RouteParams) {
  try {
    const { root } = await getApiSession();
    const { id } = await params;
    const response = await idempotentDelete(() => deleteTodo(id, root));
    revalidatePath('/todos');
    return response;
  } catch (err) {
    return errorResponse(err);
  }
}
