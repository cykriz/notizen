import { ATT_ID_PATTERN, attachmentDownloadPattern } from './attachmentUpload';
import { escapeRegex } from './escapeRegex';

// Single source of the share attachment URL shape: the rewrite below and the
// share page's attachment list both build it here.
export function shareAttachmentPath(token: string, attId: string): string {
  return `/share/${token}/attachments/${attId}`;
}

// Regex source of the same shape, attId captured; `tokenSource` is a regex source.
export function shareAttachmentPattern(tokenSource: string): string {
  return `/share/${tokenSource}/attachments/(${ATT_ID_PATTERN})`;
}

// Rewrites attachment URLs in a note's markdown body so anonymous viewers
// can fetch them via /share/{token}/attachments/:attId. Relies on the
// invariant that all in-body attachment URLs carry the "/download" suffix
// (built by lib/attachmentUpload.ts › attachmentDownloadPath, which every
// in-body link goes through via buildMarkdownLink).
// noteId is a UUID, but we still escape regex metachars defensively in case a
// non-UUID id is ever passed in.
export function rewriteAttachmentUrlsForShare(
  content: string,
  noteId: string,
  token: string,
): string {
  const pattern = new RegExp(attachmentDownloadPattern(escapeRegex(noteId)), 'g');
  return content.replace(pattern, (_match, attId: string) => shareAttachmentPath(token, attId));
}
