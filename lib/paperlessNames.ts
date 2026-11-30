import { PaperlessError, paperlessJson } from './paperlessClient';
import { PAPERLESS_NAMES_PAGE_SIZE, PAPERLESS_NAMES_TTL_MS } from './paperlessConstants';
import { type PaperlessDocument, type UpstreamDocument, UpstreamNamesSchema } from './paperlessSchemas';

// paperless returns tags, correspondent and document type as ids. This resolves
// them to names through a per-process TTL map that holds id → name and nothing
// else — no document data, nothing on disk.

const KINDS = ['tags', 'correspondents', 'document_types'] as const;
type Kind = (typeof KINDS)[number];
type NameMap = ReadonlyMap<number, string>;
export type PaperlessNames = Record<Kind, NameMap>;

const cache = new Map<Kind, { at: number; names: Promise<NameMap> }>();

function loadNames(kind: Kind): Promise<NameMap> {
  return paperlessJson(`/api/${kind}/`, UpstreamNamesSchema, {
    search: { page_size: String(PAPERLESS_NAMES_PAGE_SIZE), fields: 'id,name' },
  }).then((page) => new Map(page.results.map((r) => [r.id, r.name])));
}

// The only place that decides what stays cached: a successful load, for the TTL.
// A failed one is dropped, so the next request retries.
function namesOf(kind: Kind): Promise<NameMap> {
  const hit = cache.get(kind);
  if (hit !== undefined && Date.now() - hit.at < PAPERLESS_NAMES_TTL_MS) {
    return hit.names;
  }

  const names = loadNames(kind);
  cache.set(kind, { at: Date.now(), names });
  names.catch(() => {
    cache.delete(kind);
  });
  return names;
}

/** A token that may read documents but not a name list (any upstream error: 401/403,
 *  404, 5xx) still gets documents, with unresolved names. Only "not configured" (503)
 *  surfaces — an upstream 404 here must not turn into "Document not found". */
async function namesOrEmpty(kind: Kind): Promise<NameMap> {
  try {
    return await namesOf(kind);
  } catch (err) {
    if (err instanceof PaperlessError && err.status !== 503) {
      return new Map();
    }

    throw err;
  }
}

export async function loadPaperlessNames(): Promise<PaperlessNames> {
  const [tags, correspondents, documentTypes] = await Promise.all(KINDS.map(namesOrEmpty));
  return { tags, correspondents, document_types: documentTypes };
}

/** Test hook: forget every cached name. */
export function resetPaperlessNames(): void {
  cache.clear();
}

function nameOf(map: NameMap, id: number): string {
  return map.get(id) ?? `#${String(id)}`;
}

function optionalName(map: NameMap, id: number | null | undefined): string | null {
  return id === null || id === undefined ? null : nameOf(map, id);
}

/** The slim reply shape — built field by field, so no upstream field passes through unseen. */
export function toPaperlessDocument(doc: UpstreamDocument, names: PaperlessNames): PaperlessDocument {
  return {
    id: doc.id,
    title: doc.title,
    originalFileName: doc.original_file_name ?? null,
    created: doc.created,
    pageCount: doc.page_count ?? null,
    correspondent: optionalName(names.correspondents, doc.correspondent),
    documentType: optionalName(names.document_types, doc.document_type),
    tags: doc.tags.map((id) => ({ id, name: nameOf(names.tags, id) })),
  };
}
