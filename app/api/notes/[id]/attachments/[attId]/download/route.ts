import { NextResponse } from 'next/server';
import { z } from 'zod';
import fs from 'fs/promises';
import { createReadStream } from 'fs';
import { Readable } from 'stream';
import { getAttachmentFilePath } from '@/lib/fsNotes';
import { rawRoute } from '@/lib/apiRoute';
import { IdParams, liveNoteScope } from '@/lib/apiSchemas';
import { contentDisposition } from '@/lib/contentDisposition';

interface ByteRange { start: number; end: number }

/**
 * Parse a single-range `Range` header against a known file size.
 * Returns a satisfiable range, `null` (no/invalid/multi range → full 200), or
 * `'unsatisfiable'` (→ 416). `end` is inclusive (matches HTTP and Node streams).
 */
function parseRange(header: string | null, size: number): ByteRange | null | 'unsatisfiable' {
  if (header === null) {
    return null;
  }

  const match = /^bytes=(\d*)-(\d*)$/.exec(header.trim());
  if (match === null) {
    return null;
  } // malformed or multiple ranges → serve full

  const [, startStr, endStr] = match;
  if (startStr === '' && endStr === '') {
    return null;
  }

  let start: number;
  let end: number;
  if (startStr === '') {
    // Suffix range: last N bytes.
    const n = Number(endStr);
    if (n === 0) {
      return 'unsatisfiable';
    }

    start = Math.max(0, size - n);
    end = size - 1;
  } else {
    start = Number(startStr);
    end = endStr === '' ? size - 1 : Number(endStr);
  }

  if (start >= size) {
    return 'unsatisfiable';
  }

  if (start > end) {
    return null;
  }

  if (end >= size) {
    end = size - 1;
  }

  return { start, end };
}

// Content-Type is the attachment's own MIME type, hence the wildcard.
const FILE = '*/*';

export const GET = rawRoute({
  access: 'key',
  scopedNote: liveNoteScope,
  summary: 'Download an attachment (supports Range requests)',
  params: IdParams.extend({ attId: z.string() }),
  headers: z.object({ Range: z.string().optional().describe('Single byte range, e.g. "bytes=0-1023"') }),
  responses: {
    200: { contentType: FILE, description: "File bytes; Content-Type is the attachment's MIME type" },
    206: { contentType: FILE, description: 'Partial content (Range request)' },
    416: { description: 'Range not satisfiable — empty body, Content-Range carries the size' },
  },
}, async ({ session, params, headers }) => {
  const { filePath, fileName, mimeType } = await getAttachmentFilePath(params.id, params.attId, session.root);

  const stat = await fs.stat(filePath);
  const size = stat.size;

  const baseHeaders: Record<string, string> = {
    'Content-Type': mimeType,
    'Content-Disposition': contentDisposition(fileName, { inline: false }),
    'X-Content-Type-Options': 'nosniff',
    'Accept-Ranges': 'bytes',
  };

  const range = parseRange(headers.Range ?? null, size);
  if (range === 'unsatisfiable') {
    return new NextResponse(null, {
      status: 416,
      headers: { 'Content-Range': `bytes */${String(size)}`, 'Accept-Ranges': 'bytes' },
    });
  }

  // Range request → 206 with the requested byte slice (enables seeking and
  // Safari/iOS media playback, which refuses to play without 206 support).
  if (range !== null) {
    const { start, end } = range;
    const nodeStream = createReadStream(filePath, { start, end });
    const webStream = Readable.toWeb(nodeStream) as unknown as ReadableStream;
    return new NextResponse(webStream, {
      status: 206,
      headers: {
        ...baseHeaders,
        'Content-Range': `bytes ${String(start)}-${String(end)}/${String(size)}`,
        'Content-Length': String(end - start + 1),
      },
    });
  }

  const nodeStream = createReadStream(filePath);
  const webStream = Readable.toWeb(nodeStream) as unknown as ReadableStream;
  return new NextResponse(webStream, {
    headers: { ...baseHeaders, 'Content-Length': String(size) },
  });
});
