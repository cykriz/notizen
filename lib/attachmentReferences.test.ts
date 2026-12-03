import { describe, expect, test } from 'bun:test';

import { unreferencedAttachments } from './attachmentReferences';
import { attachmentDownloadPath } from './attachmentUpload';
import { rewriteAttachmentUrlsForShare } from './shareContent';
import type { Attachment } from './types';

const NOTE_ID = '3f1c2a9e-0000-4000-8000-000000000001';

function att(id: string, originalName: string, mimeType = 'image/png'): Attachment {
  return { id, originalName, mimeType, size: 1, relativePath: `attachments/${id}_${originalName}` };
}

const pic = att('aaaa1111', 'pic.png');
const doc = att('bbbb2222', 'doc.pdf', 'application/pdf');
const spaced = att('cccc3333', 'mein bild.png');
const url = (a: Attachment) => attachmentDownloadPath(NOTE_ID, a.id);
const ids = (list: Attachment[]) => list.map((a) => a.id);

describe('unreferencedAttachments', () => {
  test('image embed counts as linked', () => {
    expect(ids(unreferencedAttachments(`![pic.png](${url(pic)})`, [pic, doc]))).toEqual([doc.id]);
  });

  test('plain link counts as linked', () => {
    expect(ids(unreferencedAttachments(`see [doc.pdf](${url(doc)}) here`, [pic, doc]))).toEqual([pic.id]);
  });

  test('encoded name with spaces, in link text and angle-bracket destination', () => {
    expect(unreferencedAttachments(`![mein%20bild.png](${url(spaced)})`, [spaced])).toEqual([]);
    expect(unreferencedAttachments(`![mein bild.png](<${url(spaced)}>)`, [spaced])).toEqual([]);
  });

  test('link text containing brackets counts as linked', () => {
    expect(unreferencedAttachments(`[Scan [2].png](${url(pic)})`, [pic])).toEqual([]);
  });

  test('raw HTML img counts as linked', () => {
    expect(unreferencedAttachments(`<img src="${url(pic)}" width="200">`, [pic])).toEqual([]);
  });

  test('share-rewritten body gives the same answer as the raw body', () => {
    const raw = `![pic.png](${url(pic)})\n[doc.pdf](${url(doc)})`;
    const shared = rewriteAttachmentUrlsForShare(raw, NOTE_ID, 'tok123');
    expect(shared).not.toContain('/api/notes/');
    expect(unreferencedAttachments(shared, [pic, doc, spaced])).toEqual([spaced]);
  });

  test('a link to a foreign id leaves the attachment unlinked', () => {
    const foreign = attachmentDownloadPath(NOTE_ID, 'ffff9999');
    expect(unreferencedAttachments(`![x](${foreign})`, [pic])).toEqual([pic]);
  });

  test('a longer id that only starts with the attachment id does not count', () => {
    const longer = `/api/notes/${NOTE_ID}/attachments/${pic.id}00/download`;
    expect(unreferencedAttachments(`[x](${longer})`, [pic])).toEqual([pic]);
  });

  test('empty text leaves everything unlinked', () => {
    expect(unreferencedAttachments('', [pic, doc])).toEqual([pic, doc]);
  });

  test('only unlinked attachments are returned, order kept', () => {
    const body = `intro\n![pic.png](${url(pic)})\noutro`;
    expect(ids(unreferencedAttachments(body, [doc, pic, spaced]))).toEqual([doc.id, spaced.id]);
  });

  test('non-rendering forms keep the file listed', () => {
    const noDownload = `[pic](/api/notes/${NOTE_ID}/attachments/${pic.id})`;
    const relative = `![pic](${pic.relativePath})`;
    const relativeEncoded = `![pic](attachments/${spaced.id}_mein%20bild.png)`;
    expect(unreferencedAttachments(`${noDownload}\n${relative}\n${relativeEncoded}`, [pic, spaced])).toEqual([
      pic,
      spaced,
    ]);
  });

  test('no attachments → empty result', () => {
    expect(unreferencedAttachments(`![pic.png](${url(pic)})`, [])).toEqual([]);
  });
});
