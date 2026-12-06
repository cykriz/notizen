import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { listTodos, createTodo } from '@/lib/fsTodos';
import { route } from '@/lib/apiRoute';
import { CreateTodoSchema, TodoListQuerySchema } from '@/lib/apiSchemas';
import { ApiTodoSchema } from '@/lib/entitySchemas';

/** `fields` → each todo keeps only id plus the listed fields. Runs after validation. */
function projectFields(body: unknown, fields: string | undefined): unknown {
  if (fields === undefined) {
    return body;
  }

  const keep = new Set(['id', ...fields.split(',').map((f) => f.trim())]);
  return (body as Record<string, unknown>[]).map((todo) => Object.fromEntries(Object.entries(todo).filter(([key]) => keep.has(key))));
}

export const GET = route({
  access: 'key',
  summary: 'List todos (todos are never tag-scoped)',
  description: 'With `fields` each todo holds only `id` plus the listed fields, so it does not match the full Todo schema below.',
  query: TodoListQuerySchema,
  responses: { 200: z.array(ApiTodoSchema) },
  project: (body, query) => projectFields(body, query.fields),
}, async ({ session, query, reply }) => {
  const todos = (await listTodos(session.root)).filter((todo) =>
    (query.quadrant === undefined || todo.quadrant === query.quadrant)
    && (query.completed === undefined || String(todo.completed) === query.completed));
  return reply(200, todos);
});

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
