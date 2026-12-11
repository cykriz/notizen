import { test, expect, type APIRequestContext } from '@playwright/test';
import { TEST_API_KEY, TEST_API_SCOPE, TEST_PORT } from '../playwright.config';
import type { Note } from '../../lib/types';

// API-key access with tag scope (lib/apiKey.ts, lib/apiScope.ts, lib/apiSession.ts).
// The web server gets NOTIZEN_API_* via playwright.config.ts; a locally reused dev
// server needs the same values or these tests fail.

const BASE = `http://localhost:${TEST_PORT.toString()}`;
const AUTH = { Authorization: `Bearer ${TEST_API_KEY}` };
const tag = (suffix: string): string => `${TEST_API_SCOPE}/${suffix}`;

interface SpecDoc {
  paths: Record<string, Record<string, unknown>>;
}

let keyApi: APIRequestContext;
let anonApi: APIRequestContext;

test.beforeAll(async ({ playwright }) => {
  // No cookies: the key (or nothing) is the only credential.
  const noCookies = { cookies: [], origins: [] };
  keyApi = await playwright.request.newContext({ baseURL: BASE, storageState: noCookies, extraHTTPHeaders: AUTH });
  anonApi = await playwright.request.newContext({ baseURL: BASE, storageState: noCookies });
});

test.afterAll(async () => {
  await keyApi.dispose();
  await anonApi.dispose();
});

/** Create a note through the cookie session (the `request` fixture carries it). */
async function createWithCookie(request: APIRequestContext, title: string, tags: string[], content = ''): Promise<Note> {
  const res = await request.post('/api/notes', { data: { title, content, tags } });
  expect(res.status()).toBe(201);
  return (await res.json()) as Note;
}

async function uploadAttachment(api: APIRequestContext, noteId: string): Promise<{ status: number; id?: string }> {
  const res = await api.post(`/api/notes/${noteId}/attachments`, {
    multipart: { file: { name: 'a.txt', mimeType: 'text/plain', buffer: Buffer.from('hello') } },
  });
  const body = res.ok() ? ((await res.json()) as { id: string }) : undefined;
  return { status: res.status(), id: body?.id };
}

test.describe('API key', () => {
  test('auth: wrong key, no credential, pages, and Bearer precedence', async ({ request }) => {
    expect((await anonApi.get('/api/todos', { headers: { Authorization: 'Bearer wrong' } })).status()).toBe(401);
    expect((await anonApi.get('/api/todos')).status()).toBe(401);

    const page = await keyApi.get('/notes', { maxRedirects: 0 });
    expect(page.status()).toBe(307);
    expect(page.headers().location).toContain('/login');

    // A valid cookie does not rescue a wrong Bearer: the header wins.
    expect((await request.get('/api/todos', { headers: { Authorization: 'Bearer wrong' } })).status()).toBe(401);
  });

  test('todos: create, list and restore', async () => {
    const created = await keyApi.post('/api/todos', { data: { title: `API todo ${String(Date.now())}`, quadrant: 'inbox' } });
    expect(created.status()).toBe(201);
    const { id } = (await created.json()) as { id: string };
    expect((await keyApi.get('/api/todos')).status()).toBe(200);
    expect((await keyApi.delete(`/api/todos/${id}`)).status()).toBe(200);
    expect((await keyApi.post(`/api/trash/todo/${id}/restore`)).status()).toBe(200);
  });

  test('the compact description is served as text with the active scope', async () => {
    const res = await keyApi.get('/api/help');
    expect(res.status()).toBe(200);
    expect(res.headers()['content-type']).toContain('text/plain');
    const text = await res.text();
    expect(text).toContain(`Tag scope: "${TEST_API_SCOPE}"`);
    expect(text).toContain('GET /api/notes/{id} | ');
    expect((await anonApi.get('/api/help')).status()).toBe(401);
  });

  test('both descriptions answer 304 for a current ETag, and never without a key', async () => {
    for (const path of ['/api/help', '/api/openapi.json']) {
      const first = await keyApi.get(path);
      const tag = first.headers().etag;
      expect(tag, path).toMatch(/^"v1-/);
      expect(first.headers()['cache-control'], path).toBe('private, no-cache');
      expect((await keyApi.get(path, { headers: { 'If-None-Match': tag } })).status(), path).toBe(304);
      expect((await anonApi.get(path, { headers: { 'If-None-Match': tag } })).status(), path).toBe(401);
    }

    const help = (await keyApi.get('/api/help')).headers().etag;
    const spec = (await keyApi.get('/api/openapi.json')).headers().etag;
    expect(help).not.toBe(spec);
  });

  test('todos: quadrant/completed filters and fields projection', async () => {
    const title = `Filter todo ${String(Date.now())}`;
    const created = (await (await keyApi.post('/api/todos', { data: { title, quadrant: 'inbox' } })).json()) as { id: string };

    const open = (await (await keyApi.get('/api/todos?quadrant=inbox&completed=false&fields=title')).json()) as Record<string, unknown>[];
    expect(open).toContainEqual({ id: created.id, title });
    expect(open.every((todo) => Object.keys(todo).every((key) => key === 'id' || key === 'title'))).toBe(true);

    const done = (await (await keyApi.get('/api/todos?completed=true')).json()) as { id: string }[];
    expect(done.map((todo) => todo.id)).not.toContain(created.id);
    const column = (await (await keyApi.get('/api/todos?quadrant=do')).json()) as { id: string }[];
    expect(column.map((todo) => todo.id)).not.toContain(created.id);

    expect((await keyApi.get('/api/todos?fields=title,secret')).status()).toBe(400);
    expect((await keyApi.get('/api/todos?completed=yes')).status()).toBe(400);
  });

  test('notes: head and section read part of a note, after the scope check', async ({ request }) => {
    const body = '# Projekt\nIntro\n## Plan\nSchritt 1\n## Offen\nFragen';
    const inScope = await createWithCookie(request, 'Section note', [tag('x')], body);
    const privat = await createWithCookie(request, 'Section privat', ['privat'], body);

    const section = (await (await keyApi.get(`/api/notes/${inScope.id}?section=plan`)).json()) as Record<string, unknown>;
    expect(section.excerpt).toBe('## Plan\nSchritt 1');
    expect(section.truncated).toBe(true);
    expect(section).not.toHaveProperty('content');
    const head = (await (await keyApi.get(`/api/notes/${inScope.id}?head=9`)).json()) as Record<string, unknown>;
    expect(head.excerpt).toBe('# Projekt');

    const full = (await (await keyApi.get(`/api/notes/${inScope.id}`)).json()) as Note;
    expect(full.content).toBe(body);

    expect((await keyApi.get(`/api/notes/${inScope.id}?section=Nope`)).status()).toBe(400);
    expect((await keyApi.get(`/api/notes/${inScope.id}?head=0`)).status()).toBe(400);
    expect((await keyApi.get(`/api/notes/${privat.id}?section=Plan`)).status()).toBe(404);
    expect((await keyApi.get(`/api/notes/${privat.id}?section=Nope`)).status()).toBe(404);
  });

  test('excluded operations reject the key', async () => {
    expect((await keyApi.get('/api/user/settings')).status()).toBe(401);
    expect((await keyApi.delete('/api/trash/note')).status()).toBe(401);
    expect((await keyApi.delete('/api/trash/note/some-id')).status()).toBe(401);
  });

  test('notes: scope on list, read, write and search', async ({ request }) => {
    const token = `scopetoken${String(Date.now())}`;
    const privat = await createWithCookie(request, `Privat ${token}`, ['privat'], token);
    const inScope = await createWithCookie(request, `Corpus ${token}`, [tag('x')], token);

    const list = (await (await keyApi.get('/api/notes')).json()) as Note[];
    expect(list.map((n) => n.id)).toContain(inScope.id);
    expect(list.map((n) => n.id)).not.toContain(privat.id);
    expect((await keyApi.get(`/api/notes/${privat.id}`)).status()).toBe(404);
    expect((await keyApi.get(`/api/notes/${inScope.id}`)).status()).toBe(200);

    const hits = (await (await keyApi.get(`/api/notes/search?q=${token}`)).json()) as { id: string }[];
    expect(hits.map((h) => h.id)).toEqual([inScope.id]);
    expect((await keyApi.get('/api/notes/search?q=')).status()).toBe(400);
    const listed = (await (await keyApi.get(`/api/notes/search?tag=${tag('x')}&limit=50`)).json()) as { id: string }[];
    expect(listed.map((h) => h.id)).toContain(inScope.id);
    expect(listed.map((h) => h.id)).not.toContain(privat.id);
    expect((await keyApi.get('/api/notes/search')).status()).toBe(400);

    const untagged = await keyApi.post('/api/notes', { data: { title: 'No tags', content: '' } });
    expect(((await untagged.json()) as Note).tags).toEqual([TEST_API_SCOPE]);
    const withId = await keyApi.post('/api/notes', { data: { title: 'x', content: '', id: privat.id } });
    expect(withId.status()).toBe(400);
    expect(await withId.text()).not.toContain(token);

    const retag = await keyApi.put(`/api/notes/${inScope.id}`, { data: { tags: ['privat'] } });
    expect(((await retag.json()) as Note).tags).toEqual([`${TEST_API_SCOPE}/privat`]);

    // A stale X-Expected-UpdatedAt on a foreign note must not leak it via the 409 body.
    const stale = await keyApi.put(`/api/notes/${privat.id}`, {
      data: { title: 'x' },
      headers: { 'X-Expected-UpdatedAt': '2000-01-01T00:00:00.000Z' },
    });
    expect(stale.status()).toBe(404);
    expect(await stale.text()).not.toContain('serverVersion');

    // Valid cookie AND valid key: the key path (with scope) decides.
    const both = await request.get(`/api/notes/${privat.id}`, { headers: AUTH });
    expect(both.status()).toBe(404);
  });

  test('a key update keeps the personal tags a note carries and places new ones under the scope', async ({ request }) => {
    const note = await createWithCookie(request, 'Mixed tags', [tag('x'), 'privat']);
    const res = await keyApi.put(`/api/notes/${note.id}`, { data: { tags: [tag('x'), 'privat', 'neu'] } });
    expect(res.status()).toBe(200);
    expect(((await res.json()) as Note).tags).toEqual([tag('x'), 'privat', tag('neu')]);
  });

  test('key writes resolve [[Title]] against notes in scope only', async ({ request }) => {
    // Unique per run: a CI retry reuses the notes root, and a second target would make the title ambiguous.
    const run = String(Date.now());
    const title = `Wiki Target ${run}: A / B (C)`;
    const target = await createWithCookie(request, title, [tag('wiki')]);
    await createWithCookie(request, `Wiki Hidden ${run}`, ['private/wiki']);
    const content = `see [[${title.toLowerCase()}]] and [[Wiki Hidden ${run}]]`;
    const created = await keyApi.post('/api/notes', { data: { title: `Wiki Source ${run}`, content } });
    expect(created.status()).toBe(201);
    const note = (await created.json()) as Note;
    expect(note.content).toBe(`see [${title}](/notes/${target.id}) and [[Wiki Hidden ${run}]]`);

    const updated = await keyApi.put(`/api/notes/${note.id}`, { data: { content: `[[${title}|t]]` } });
    expect(((await updated.json()) as Note).content).toBe(`[t](/notes/${target.id})`);
  });

  test('search limit is capped', async ({ request }) => {
    const token = `limittoken${String(Date.now())}`;
    await Promise.all(Array.from({ length: 52 }, (_, i) => createWithCookie(request, `L${String(i)} ${token}`, [tag('l')])));
    const hits = (await (await keyApi.get(`/api/notes/search?q=${token}&limit=100`)).json()) as unknown[];
    expect(hits).toHaveLength(50);
  });

  test('attachments and trash follow the scope', async ({ request }) => {
    const privat = await createWithCookie(request, 'Privat attach', ['privat']);
    const inScope = await createWithCookie(request, 'Corpus attach', [tag('a')]);
    expect((await uploadAttachment(keyApi, inScope.id)).status).toBe(201);
    expect((await uploadAttachment(keyApi, privat.id)).status).toBe(404);

    const trashedPrivat = await createWithCookie(request, 'Trash privat', ['privat']);
    const trashedCorpus = await createWithCookie(request, 'Trash corpus', [tag('t')]);
    expect((await request.delete(`/api/notes/${trashedPrivat.id}`)).status()).toBe(200);
    expect((await keyApi.delete(`/api/notes/${trashedCorpus.id}`)).status()).toBe(200);

    const trash = (await (await keyApi.get('/api/trash')).json()) as { notes: { id: string }[] };
    expect(trash.notes.map((n) => n.id)).toContain(trashedCorpus.id);
    expect(trash.notes.map((n) => n.id)).not.toContain(trashedPrivat.id);

    // Key: deleting an already trashed or unknown id is a 404; cookie keeps the idempotent 200.
    expect((await keyApi.delete(`/api/notes/${trashedCorpus.id}`)).status()).toBe(404);
    expect((await keyApi.delete('/api/notes/00000000-0000-4000-8000-000000000000')).status()).toBe(404);
    expect((await request.delete(`/api/notes/${trashedCorpus.id}`)).status()).toBe(200);

    expect((await keyApi.post(`/api/trash/note/${trashedPrivat.id}/restore`)).status()).toBe(404);
    expect((await keyApi.post(`/api/trash/note/${trashedCorpus.id}/restore`)).status()).toBe(200);
  });

  test('every {id} note/trash operation in the spec answers 404 for an out-of-scope note', async ({ request }) => {
    // Real ids throughout — a fake attId or a live note on a trash path would 404
    // for an unrelated reason and hide a missing scope check.
    const privat = await createWithCookie(request, 'Spec loop privat', ['privat']);
    const att = await uploadAttachment(request, privat.id);
    expect(att.status).toBe(201);
    const trashed = await createWithCookie(request, 'Spec loop trashed', ['privat']);
    expect((await request.delete(`/api/notes/${trashed.id}`)).status()).toBe(200);

    const spec = (await (await keyApi.get('/api/openapi.json')).json()) as SpecDoc;
    const scoped = Object.entries(spec.paths).filter(
      ([path]) => path.includes('{id}') && (path.startsWith('/api/notes') || path.startsWith('/api/trash')),
    );
    expect(scoped.length).toBeGreaterThan(3);

    for (const [template, ops] of scoped) {
      const noteId = template.startsWith('/api/trash') ? trashed.id : privat.id;
      const url = template.replace('{id}', noteId).replace('{attId}', att.id ?? '').replace('{type}', 'note');
      for (const method of Object.keys(ops)) {
        const res = await keyApi.fetch(url, {
          method: method.toUpperCase(),
          ...(method === 'put' ? { data: { title: 'x' } } : {}),
          ...(method === 'post' && template.endsWith('/attachments')
            ? { multipart: { file: { name: 'b.txt', mimeType: 'text/plain', buffer: Buffer.from('x') } } }
            : {}),
        });
        expect(res.status(), `${method.toUpperCase()} ${template}`).toBe(404);
      }
    }
  });
});
