import http from 'http';

// A stand-in for paperless-ngx (the read endpoints notizen calls, plus post_document/),
// started by global-setup. Runs under Playwright's Node runner, hence node:http, not Bun.serve.

export const PAPERLESS_STUB_PORT = 3101;
export const PAPERLESS_STUB_TOKEN = 'e2e-paperless-token';

export const STUB_TASK = '0f1e2d3c-4b5a-4968-8776-655443322110';

export const STUB_DOCS = [
  { id: 1, title: 'Stromrechnung März', original_file_name: 'strom.pdf', created: '2026-03-02', tags: [10], correspondent: 20, document_type: 30, page_count: 1, content: 'Stromrechnung OCR text' },
  { id: 2, title: 'Mietvertrag', original_file_name: 'miete.pdf', created: '2025-01-15', tags: [], correspondent: null, document_type: null, page_count: 4, content: 'Mietvertrag OCR text' },
];

const PDF = Buffer.from('%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj 2 0 obj<</Type/Pages/Count 0/Kids[]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n');
// 1×1 transparent PNG.
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=', 'base64');
const NAMES: Record<string, { id: number; name: string }[]> = {
  tags: [{ id: 10, name: 'finanzen' }],
  correspondents: [{ id: 20, name: 'Stadtwerke' }],
  document_types: [{ id: 30, name: 'Rechnung' }],
};

function json(res: http.ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { 'Content-Type': 'application/json' }).end(JSON.stringify(body));
}

function file(req: http.IncomingMessage, res: http.ServerResponse, bytes: Buffer, type: string, disposition: string): void {
  const base = { 'Content-Type': type, 'Accept-Ranges': 'bytes', 'Content-Disposition': disposition };
  const match = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range ?? '');
  if (match === null) {
    res.writeHead(200, { ...base, 'Content-Length': String(bytes.length) }).end(bytes);
    return;
  }

  const start = Number(match[1]);
  const end = match[2] === '' ? bytes.length - 1 : Math.min(Number(match[2]), bytes.length - 1);
  if (start >= bytes.length) {
    res.writeHead(416, { 'Content-Range': `bytes */${String(bytes.length)}` }).end();
    return;
  }

  res.writeHead(206, { ...base, 'Content-Range': `bytes ${String(start)}-${String(end)}/${String(bytes.length)}`, 'Content-Length': String(end - start + 1) })
    .end(bytes.subarray(start, end + 1));
}

/** post_document/: accepts only a lone `document` field, so a forwarded extra field fails the upload. */
async function upload(req: http.IncomingMessage, res: http.ServerResponse): Promise<void> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(chunk as Buffer);
  }

  const form = await new Request('http://stub/', { method: 'POST', headers: { 'content-type': req.headers['content-type'] ?? '' }, body: Buffer.concat(chunks) }).formData();
  const keys = [...form.keys()];
  if (keys.length !== 1 || !(form.get('document') instanceof File)) {
    json(res, 400, { detail: `unexpected fields: ${keys.join(',')}` });
    return;
  }

  json(res, 200, STUB_TASK);
}

function handle(req: http.IncomingMessage, res: http.ServerResponse): void {
  if (req.headers.authorization !== `Token ${PAPERLESS_STUB_TOKEN}`) {
    json(res, 401, { detail: 'Invalid token.' });
    return;
  }

  const url = new URL(req.url ?? '/', `http://localhost:${String(PAPERLESS_STUB_PORT)}`);
  if (req.method === 'POST' && url.pathname === '/api/documents/post_document/') {
    void upload(req, res);
    return;
  }

  if (req.method !== 'GET') {
    json(res, 405, { detail: 'method not allowed' });
    return;
  }

  const names = /^\/api\/(tags|correspondents|document_types)\/$/.exec(url.pathname);
  if (names !== null) {
    json(res, 200, { count: NAMES[names[1]].length, next: null, results: NAMES[names[1]] });
    return;
  }

  if (url.pathname === '/api/documents/') {
    // As paperless 3.x: `query` matches whole words, `text` substrings — both over title and OCR text.
    const query = url.searchParams.get('query')?.toLowerCase();
    const text = url.searchParams.get('text')?.toLowerCase();
    if (query !== undefined && text !== undefined) {
      json(res, 400, { detail: 'Specify only one of text, title_search, query, or more_like_id.' });
      return;
    }

    const haystack = (d: typeof STUB_DOCS[number]) => `${d.title} ${d.content}`.toLowerCase();
    const results = STUB_DOCS
      .filter((d) => query === undefined || haystack(d).split(/[^\p{L}\p{N}]+/u).includes(query))
      .filter((d) => text === undefined || haystack(d).includes(text))
      .map(({ content: _content, ...rest }) => ({ ...rest, owner: 1 }));
    json(res, 200, { count: results.length, next: null, previous: null, results });
    return;
  }

  const doc = /^\/api\/documents\/(\d+)\/(?:(thumb|preview|download)\/)?$/.exec(url.pathname);
  const found = doc === null ? undefined : STUB_DOCS.find((d) => d.id === Number(doc[1]));
  if (doc === null || found === undefined) {
    json(res, 404, { detail: 'Not found.' });
    return;
  }

  // An optional group: absent for the metadata path, whatever the regex typings say.
  const variant = doc[2] as string | undefined;
  if (variant === undefined) {
    json(res, 200, { ...found, owner: 1, permissions: { view: { users: [] } } });
  } else if (variant === 'thumb') {
    file(req, res, PNG, 'image/png', 'inline; filename="thumb.png"');
  } else {
    file(req, res, PDF, 'application/pdf', `${variant === 'preview' ? 'inline' : 'attachment'}; filename="${found.original_file_name}"`);
  }
}

export async function startPaperlessStub(): Promise<() => Promise<void>> {
  const server = http.createServer(handle);
  await new Promise<void>((resolve) => server.listen(PAPERLESS_STUB_PORT, resolve));
  return () => new Promise<void>((resolve) => {
    server.close(() => {
      resolve();
    });
  });
}
