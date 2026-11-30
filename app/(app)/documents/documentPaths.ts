import { PAPERLESS_DOCUMENTS_API } from '@/lib/paperlessConstants';
import type { DocumentVariant } from '@/lib/types';
import { DOCUMENTS_PATH } from '@/lib/pathConstants';

// Every URL the documents UI builds for one document, in one place.

/** The app page of one document: `/documents/<id>`. */
export function documentPath(id: number | string): string {
  return `${DOCUMENTS_PATH}/${String(id)}`;
}

/** The passthrough API of one document; `variant` = thumb | preview | download. */
export function documentApiPath(id: number | string, variant?: DocumentVariant): string {
  const base = `${PAPERLESS_DOCUMENTS_API}/${String(id)}`;
  return variant === undefined ? base : `${base}/${variant}`;
}
