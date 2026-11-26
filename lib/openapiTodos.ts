import { z } from 'zod';
import { CreateTodoSchema, TodoConflictSchema, UpdateTodoSchema } from './apiSchemas';
import { TodoResponseSchema } from './schemas';
import { TODO_ERROR_RESPONSES, jsonBody, jsonResponse, pathParams, type PathDocs } from './openapiHelpers';

const TODO = '/api/todos/{id}';

export const TODO_PATHS: PathDocs = {
  '/api/todos': {
    get: {
      summary: 'List todos (todos are never tag-scoped)',
      responses: { 200: jsonResponse('Todos', z.array(TodoResponseSchema)), ...TODO_ERROR_RESPONSES },
    },
    post: {
      summary: 'Create a todo — use quadrant "inbox" ("Eingang")',
      requestBody: jsonBody(CreateTodoSchema),
      responses: { 201: jsonResponse('Created todo', TodoResponseSchema), ...TODO_ERROR_RESPONSES },
    },
  },
  [TODO]: {
    get: {
      summary: 'Get a todo',
      parameters: pathParams(TODO),
      responses: { 200: jsonResponse('Todo', TodoResponseSchema), ...TODO_ERROR_RESPONSES },
    },
    put: {
      summary: 'Update a todo; completed: true ticks it off',
      parameters: [
        ...pathParams(TODO),
        { name: 'X-Expected-UpdatedAt', in: 'header', required: false, schema: { type: 'string' } },
      ],
      requestBody: jsonBody(UpdateTodoSchema),
      responses: {
        200: jsonResponse('Updated todo', TodoResponseSchema),
        409: jsonResponse('Conflict', TodoConflictSchema),
        ...TODO_ERROR_RESPONSES,
      },
    },
    delete: {
      summary: 'Move a todo to the trash (restorable); idempotent — an unknown or trashed id also answers 200',
      parameters: pathParams(TODO),
      responses: { 200: jsonResponse('Moved to trash, or already gone'), 401: TODO_ERROR_RESPONSES[401] },
    },
  },
};
