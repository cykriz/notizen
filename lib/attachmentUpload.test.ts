import { describe, expect, test } from 'bun:test';

import type { Attachment } from './fsNotes';
import {
  appendLinks,
  buildMarkdownLink,
  computeUploadPercent,
  formatUploadLabel,
} from './attachmentUpload';

const att = (over: Partial<Attachment>): Attachment => ({
  id: 'abc123',
  originalName: 'file.bin',
  mimeType: 'application/octet-stream',
  size: 0,
  relativePath: 'attachments/abc123_file.bin',
  ...over,
});

describe('buildMarkdownLink', () => {
  test('image → image embed syntax', () => {
    const link = buildMarkdownLink(att({ originalName: 'pic.png', mimeType: 'image/png' }), 'n1');
    expect(link).toBe('![pic.png](/api/notes/n1/attachments/abc123/download)');
  });

  test('non-image (video) → plain link syntax', () => {
    const link = buildMarkdownLink(att({ originalName: 'clip.mp4', mimeType: 'video/mp4' }), 'n1');
    expect(link).toBe('[clip.mp4](/api/notes/n1/attachments/abc123/download)');
  });
});

describe('appendLinks', () => {
  const links = ['[a](/a)', '[b](/b)'];

  test('empty links → content unchanged', () => {
    expect(appendLinks('hello', [])).toBe('hello');
  });

  test('empty content → no leading separator', () => {
    expect(appendLinks('', links)).toBe('[a](/a)\n[b](/b)\n');
  });

  test('content without trailing newline → separator inserted', () => {
    expect(appendLinks('text', links)).toBe('text\n[a](/a)\n[b](/b)\n');
  });

  test('content ending in newline → no extra separator', () => {
    expect(appendLinks('text\n', links)).toBe('text\n[a](/a)\n[b](/b)\n');
  });

  test('single link', () => {
    expect(appendLinks('text', ['[a](/a)'])).toBe('text\n[a](/a)\n');
  });
});

describe('computeUploadPercent', () => {
  test('total of 0 → 0', () => {
    expect(computeUploadPercent(0, 0, 0, 0, 0)).toBe(0);
  });

  test('single file half-way', () => {
    expect(computeUploadPercent(0, 100, 50, 100, 100)).toBe(50);
  });

  test('second of two files, first done, current half-way → overall 75', () => {
    expect(computeUploadPercent(100, 100, 50, 100, 200)).toBe(75);
  });

  test('multipart overhead (loaded > file bytes) clamps fraction → never over 100', () => {
    // event total is the multipart body (110) > file.size (100); loaded=110 → frac 1
    expect(computeUploadPercent(0, 100, 110, 110, 100)).toBe(100);
  });

  test('eventTotal 0 → no current-file contribution', () => {
    expect(computeUploadPercent(100, 100, 0, 0, 200)).toBe(50);
  });
});

describe('formatUploadLabel', () => {
  test('formats index, count and name', () => {
    expect(formatUploadLabel({ fileIndex: 2, fileCount: 3, fileName: 'clip.mp4', percent: 40 })).toBe(
      'Datei 2/3: clip.mp4',
    );
  });
});
