import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { listTodos, createTodo } from '@/lib/fsTodos';
import { route } from '@/lib/apiRoute';
import { CreateTodoSchema } from '@/lib/apiSchemas';
import { ApiTodoSchema } from '@/lib/entitySchemas';

export const GET = route({
  access: 'key',
  summary: 'List todos (todos are never tag-scoped)',
  responses: { 200: z.array(ApiTodoSchema) },
}, async ({ session, reply }) => reply(200, await listTodos(session.root)));

export const POST = route({
  access: 'key',
  summary: 'Create a todo — use quadrant "inbox" ("Eingang")',
  body: CreateTodoSchema,
  responses: { 201: ApiTodoSchema },
}, async ({ session, body, reply }) => {
  const todo = await createTodo(body, session.root);
  revalidatePath('/todos');
  return reply(201, todo);
});
