import { revalidatePath } from 'next/cache';
import { getTodo, updateTodo, deleteTodo } from '@/lib/fsTodos';
import { route } from '@/lib/apiRoute';
import { findConflict, ignoreNotFound } from '@/lib/apiHelpers';
import { ExpectedVersionHeaders, IdParams, UpdateTodoSchema } from '@/lib/apiSchemas';
import { ApiTodoSchema, ErrorSchema, SuccessSchema, TodoConflictSchema } from '@/lib/entitySchemas';

export const GET = route({
  access: 'key',
  summary: 'Get a todo',
  params: IdParams,
  responses: { 200: ApiTodoSchema, 404: ErrorSchema },
}, async ({ session, params, reply }) => {
  const todo = await getTodo(params.id, session.root);
  return todo ? reply(200, todo) : reply(404, { error: 'Todo not found' });
});

export const PUT = route({
  access: 'key',
  summary: 'Update a todo; completed: true ticks it off',
  description: 'On 409 the body carries the current todo in serverVersion: re-apply the change to it and retry once.',
  params: IdParams,
  headers: ExpectedVersionHeaders,
  body: UpdateTodoSchema,
  responses: { 200: ApiTodoSchema, 404: ErrorSchema, 409: TodoConflictSchema },
}, async ({ session, params, headers, body, reply }) => {
  const conflict = await findConflict(headers['X-Expected-UpdatedAt'], () => getTodo(params.id, session.root));
  if (conflict) {
    return reply(409, { error: 'conflict', serverVersion: conflict });
  }

  const todo = await updateTodo(params.id, body, session.root);
  revalidatePath('/todos');
  return reply(200, todo);
});

export const DELETE = route({
  access: 'key',
  summary: 'Move a todo to the trash (restorable); idempotent — an unknown or trashed id also answers 200',
  params: IdParams,
  responses: { 200: SuccessSchema },
}, async ({ session, params, reply }) => {
  await ignoreNotFound(() => deleteTodo(params.id, session.root));
  revalidatePath('/todos');
  return reply(200, { success: true });
});
