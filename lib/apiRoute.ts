import { type NextRequest, NextResponse } from 'next/server';
import type { z } from 'zod';
import { getApiSession, getUserSession, type ApiSession } from './auth';
import { AUTH_VIA, IF_NONE_MATCH } from './apiKeyConstants';
import { hasEtag, withEtag } from './apiEtag';
import { errorResponse, formatZodError } from './apiHelpers';
import { scopeNoteSession, scopeTrashedNoteSession, type NoteSession } from './apiSession';

// The one declaration of an API operation. route() picks the session by `access`,
// runs the note scope check, parses params/query/headers/body with zod (400),
// type-checks every reply against `responses` at compile time and validates it at
// run time (500), and attaches the contract to the handler for the OpenAPI spec
// (lib/openapi.ts via lib/apiManifest.ts). lib/apiContract.test.ts keeps it honest.

// 'key' = cookie OR API key; 'cookie' = the app only; 'public' = no auth (health).
export type Access = 'key' | 'cookie' | 'public';

// The route-handler exports route() serves; the spec and the contract test read these.
export const HTTP_METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'] as const;

/** A response rawRoute() documents but does not validate; no contentType = no body. */
export interface RawContent {
  contentType?: string;
  description: string;
}

type Responses = Record<number, z.ZodType>;
type Out<S> = S extends z.ZodType ? z.output<S> : undefined;
type Status<R> = keyof R & number;
type Reply<R extends Responses> = { [S in Status<R>]: { status: S; body: z.input<R[S]> } }[Status<R>];
type ParamStrings<P> = P extends z.ZodObject ? { [K in keyof z.input<P>]: string } : Record<never, never>;
type SessionFor<A extends Access> = A extends 'key' ? NoteSession : A extends 'cookie' ? { root: string; username: string } : null;

/** Which note an `{id}` route touches; null = none (restore with type=todo). Key requests only. */
interface ScopedNote<P> {
  trashed: boolean;
  id: (params: P) => string | null;
}

interface Definition<A extends Access, P, Q, H, B, F, R> {
  access: A;
  summary: string;
  description?: string;
  params?: P;
  query?: Q;
  headers?: H;
  body?: B;
  form?: F;
  scopedNote?: A extends 'key' ? ScopedNote<Out<P>> : never;
  responses: R;
  // Narrows a 200 AFTER it passed its schema (GET /api/todos?fields=), so the
  // declared schema stays strict and a handler bug cannot hide behind a partial one.
  project?: (body: unknown, query: Out<Q>) => unknown;
}

interface Context<A extends Access, P, Q, H, B, F> {
  request: NextRequest;
  session: SessionFor<A>;
  params: Out<P>;
  query: Out<Q>;
  headers: Out<H>;
  body: Out<B>;
  form: Out<F>;
}

/** The runtime view of a definition, read by the spec builder and the contract test. */
export type RouteContract = Definition<Access, z.ZodObject, z.ZodObject, z.ZodObject, z.ZodType, z.ZodObject, Record<number, z.ZodType | RawContent>>;

type Handler<P> = ((request: NextRequest, ctx: { params: Promise<ParamStrings<P>> }) => Promise<Response>) & {
  [CONTRACT]: RouteContract;
};

const CONTRACT = Symbol.for('notizen.apiContract');

export function getContract(value: unknown): RouteContract | undefined {
  return typeof value === 'function' ? (value as Partial<Handler<unknown>>)[CONTRACT] : undefined;
}

type Schema = z.ZodType | undefined;

/** A JSON operation: every reply is typed by and validated against `responses`. */
export function route<A extends Access, R extends Responses, P extends Schema = undefined, Q extends Schema = undefined, H extends Schema = undefined, B extends Schema = undefined, F extends Schema = undefined>(
  definition: Definition<A, P, Q, H, B, F, R>,
  handler: (ctx: Context<A, P, Q, H, B, F> & { reply: <S extends Status<R>>(status: S, body: z.input<R[S]>) => Reply<R> }) => Reply<R> | Promise<Reply<R>>,
): Handler<P> {
  const reply = (status: number, body: unknown) => ({ status, body });
  return attach(definition, async (ctx) => {
    const result = (await handler({ ...ctx, reply } as never)) as { status: number; body: unknown };
    const schema = definition.responses[result.status] as z.ZodType | undefined;
    const check = schema?.safeParse(result.body);
    if (check?.success !== true) {
      console.error(`route(): ${String(result.status)} body breaks the contract of "${definition.summary}"`, check?.error.issues);
      return NextResponse.json({ error: 'Response does not match the API contract' }, { status: 500 });
    }

    // The ORIGINAL body: zod's output would silently drop fields.
    const sent = result.status === 200 && definition.project ? definition.project(result.body, ctx.query as Out<Q>) : result.body;
    return NextResponse.json(sent, { status: result.status });
  });
}

/** Escape hatch for a binary response or a generated text/plain view: documented as RawContent, never validated. */
export function rawRoute<A extends Access, P extends Schema = undefined, H extends Schema = undefined, Q extends Schema = undefined>(
  definition: Definition<A, P, Q, H, undefined, undefined, Record<number, RawContent>>,
  handler: (ctx: Context<A, P, Q, H, undefined, undefined>) => Promise<Response>,
): Handler<P> {
  return attach(definition, handler as (ctx: Context<Access, Schema, Schema, Schema, Schema, Schema>) => Promise<Response>);
}

class InvalidInput extends Error {}

function parse(schema: Schema, value: unknown): unknown {
  if (schema === undefined) {
    return undefined;
  }

  const parsed = schema.safeParse(value);
  if (!parsed.success) {
    throw new InvalidInput(formatZodError(parsed.error));
  }

  return parsed.data;
}

async function readOr(read: () => Promise<unknown>, message: string): Promise<unknown> {
  try {
    return await read();
  } catch {
    throw new InvalidInput(message);
  }
}

async function authenticate(access: Access): Promise<ApiSession | { root: string; username: string } | null> {
  if (access === 'public') {
    return null;
  }

  return access === 'cookie' ? await getUserSession() : await getApiSession();
}

/** The scope check of `scopedNote`, for key requests only (lib/apiSession.ts). */
async function applyScope(contract: RouteContract, session: unknown, params: unknown): Promise<unknown> {
  const scoped = contract.scopedNote;
  const api = session as ApiSession | null;
  if (scoped === undefined || api?.via !== AUTH_VIA.API_KEY) {
    return session;
  }

  const noteId = scoped.id(params as never);
  if (noteId === null) {
    return session;
  }

  return scoped.trashed ? await scopeTrashedNoteSession(api, noteId) : await scopeNoteSession(api, noteId);
}

function attach<P>(
  definition: object,
  run: (ctx: Context<Access, Schema, Schema, Schema, Schema, Schema>) => Promise<Response>,
): Handler<P> {
  const contract = definition as RouteContract;
  const handler = async (request: NextRequest, ctx: { params: Promise<unknown> }): Promise<Response> => {
    try {
      // Auth first (a key on a cookie route stays 401), then the scope check, and
      // only then the body — an out-of-scope id is a 404 whatever else is sent.
      const authenticated = await authenticate(contract.access);
      const params = parse(contract.params, await ctx.params);
      const session = await applyScope(contract, authenticated, params);
      const query = parse(contract.query, Object.fromEntries(request.nextUrl.searchParams));
      // headers.get is case-insensitive; Object.fromEntries(request.headers) would
      // lowercase every key and silently miss "X-Expected-UpdatedAt".
      const headers = parse(contract.headers, Object.fromEntries(
        Object.keys(contract.headers?.shape ?? {}).flatMap((k) => {
          const v = request.headers.get(k);
          return v === null ? [] : [[k, v]];
        }),
      ));
      const body = contract.body && parse(contract.body, await readOr(() => request.json(), 'Invalid JSON body'));
      const form = contract.form && parse(contract.form, Object.fromEntries(await readOr(() => request.formData(), 'Expected multipart/form-data') as FormData));
      const response = await run({ request, session, params, query, headers, body, form } as never);
      return hasEtag(contract) ? await withEtag(response, (headers as Record<string, string | undefined>)[IF_NONE_MATCH]) : response;
    } catch (err) {
      return err instanceof InvalidInput
        ? NextResponse.json({ error: err.message }, { status: 400 })
        : errorResponse(err);
    }
  };

  return Object.assign(handler, { [CONTRACT]: contract }) as unknown as Handler<P>;
}
