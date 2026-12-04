// paperless-ngx passthrough (lib/paperlessClient.ts). Feature-scoped constants live
// here because lib/constants.ts is at its line cap.

export const PAPERLESS_URL_ENV = 'PAPERLESS_URL';
export const PAPERLESS_TOKEN_ENV = 'PAPERLESS_TOKEN';

// Every notizen route under this prefix is a live passthrough: the service worker
// bypasses it (SW_BYPASS_API_PREFIXES) and proxy.ts marks every reply no-store.
export const PAPERLESS_API_PREFIX = '/api/paperless/';
export const PAPERLESS_DOCUMENTS_API = `${PAPERLESS_API_PREFIX}documents`;

// Until the upstream response headers arrive; a running body stream is not cut off.
export const PAPERLESS_TIMEOUT_MS = 10_000;
// The upload sends the whole file before paperless answers: a large scan over the NAS link needs longer.
export const PAPERLESS_UPLOAD_TIMEOUT_MS = 120_000;
// Tag / correspondent / document-type names only — never document data.
export const PAPERLESS_NAMES_TTL_MS = 5 * 60_000;
export const PAPERLESS_NAMES_PAGE_SIZE = 1000;

export const PAPERLESS_PAGE_SIZE_DEFAULT = 25;
export const PAPERLESS_PAGE_SIZE_MAX = 100;

// The upstream fields the list reply is built from (paperless `fields=` filter).
export const PAPERLESS_LIST_FIELDS = [
  'id', 'title', 'original_file_name', 'created', 'tags', 'correspondent', 'document_type', 'page_count',
] as const;

// The binary variants of one document and where paperless serves them.
export const PAPERLESS_VARIANT = { THUMB: 'thumb', PREVIEW: 'preview', DOWNLOAD: 'download' } as const;
export const PAPERLESS_VARIANTS = Object.values(PAPERLESS_VARIANT);

// Fixed messages: errorResponse echoes err.message, so nothing upstream may end up in one.
export const PAPERLESS_ERROR = {
  OFF: 'paperless integration is not configured (PAPERLESS_URL / PAPERLESS_TOKEN)',
  UNREACHABLE: 'paperless is unreachable',
  TOKEN: 'paperless rejected the token — PAPERLESS_TOKEN is misconfigured',
  NOT_FOUND: 'Document not found',
  PAGE_NOT_FOUND: 'Page out of range',
  UPSTREAM: 'paperless answered with an error',
  UNSUPPORTED_FILE: 'paperless rejected the file (unsupported type or empty)',
} as const;

// UI copy of the "Dokumente" view.
export const DOCUMENTS_LABEL = 'Dokumente';
export const DOCUMENTS_OFFLINE_HINT = 'Dokumente sind nur online verfügbar';
export const DOCUMENTS_ERROR_HINT = 'Dokumente konnten nicht geladen werden';
export const DOCUMENTS_EMPTY_HINT = 'Keine Dokumente gefunden';
export const DOCUMENTS_SEARCH_PLACEHOLDER = 'Dokumente durchsuchen …';
export const DOCUMENTS_LOAD_MORE = 'Mehr laden';
export const DOCUMENTS_DOWNLOAD = 'Herunterladen';
export const DOCUMENTS_OPEN_PDF = 'PDF öffnen';
export const DOCUMENTS_SELECT_HINT = 'Wähle ein Dokument aus';
export const DOCUMENTS_NOT_FOUND_HINT = 'Dokument nicht gefunden';
export const DOCUMENTS_OPEN_LIST = 'Dokumentliste öffnen';
export const DOCUMENTS_SEARCH_DEBOUNCE_MS = 300;

// The load states of the documents UI (sidebar list, document pane).
export const DOCUMENTS_STATUS = {
  LOADING: 'loading',
  READY: 'ready',
  ERROR: 'error',
  OFFLINE: 'offline',
  NOT_FOUND: 'not-found',
} as const;
