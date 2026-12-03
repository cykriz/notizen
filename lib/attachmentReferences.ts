import { attachmentDownloadPattern } from './attachmentUpload';
import { shareAttachmentPattern } from './shareContent';
import type { Attachment } from './types';

// The two URL shapes under which an attachment actually renders: the app's
// download route (lib/attachmentUpload.ts › attachmentDownloadPath) and the
// share route the share page rewrites it to (lib/shareContent.ts). Forms that
// resolve to nothing — `/attachments/<id>` without "/download", a relative
// `attachments/<id>_<name>` — deliberately do not count, so a file behind such
// a broken link stays listed instead of disappearing. The ids are hex, which
// URL encoding leaves untouched, so no decode step is needed.
// One URL path segment (note id or share token), as a regex source.
const SEGMENT = '[^/\\s)>"\']+';
const LINKED_ID_RES = [
  new RegExp(`${attachmentDownloadPattern(SEGMENT)}(?![\\w-])`, 'g'),
  new RegExp(`${shareAttachmentPattern(SEGMENT)}(?![\\w/-])`, 'g'),
];

function linkedIds(content: string): Set<string> {
  const ids = new Set<string>();
  for (const re of LINKED_ID_RES) {
    for (const [, id] of content.matchAll(re)) {
      ids.add(id);
    }
  }

  return ids;
}

/**
 * The attachments the body does not render inline — what the "Anhänge" list
 * shows. Scans the whole body rather than parsing link syntax, so image embeds,
 * plain links, link text containing `]`, angle-bracket destinations and raw
 * HTML `<img src>` all count alike. Order of `attachments` is kept.
 */
export function unreferencedAttachments(content: string, attachments: Attachment[]): Attachment[] {
  if (attachments.length === 0) {
    return attachments;
  }

  const linked = linkedIds(content);
  return attachments.filter((a) => !linked.has(a.id));
}
