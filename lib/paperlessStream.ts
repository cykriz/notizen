import { NextResponse } from 'next/server';
import { contentDisposition } from './contentDisposition';
import { isInlineSafeMime } from './mediaTypes';

// Passing a paperless file response through to the client. Split from paperlessClient.ts,
// which keeps the URL and token; this module never sees either.

/** The file name in an upstream Content-Disposition (RFC 5987 `filename*` wins), or null. */
export function dispositionFileName(header: string | null): string | null {
  if (header === null) {
    return null;
  }

  const extended = /filename\*\s*=\s*[^']*'[^']*'([^;]+)/i.exec(header);
  if (extended !== null) {
    try {
      return decodeURIComponent(extended[1].trim());
    } catch {
      // Malformed percent-encoding: fall back to the plain parameter.
    }
  }

  // A quoted value may contain `;` — read it as a quoted-string first, a token second.
  const quoted = /filename\s*=\s*"((?:[^"\\]|\\.)*)"/i.exec(header);
  if (quoted !== null) {
    return quoted[1].replace(/\\(.)/g, '$1');
  }

  const token = /filename\s*=\s*([^;\s]+)/i.exec(header);
  return token === null ? null : token[1];
}

// Upstream headers that pass through; everything else (Set-Cookie, Server, Vary …) is dropped.
const PASS_HEADERS = ['Content-Type', 'Content-Length', 'Content-Range', 'Accept-Ranges'] as const;

/**
 * Streams the upstream body through unbuffered. Status (200/206/416) passes through;
 * Content-Disposition is always set and rebuilt (never copied), so a hostile file name
 * cannot break the header and an upstream HTML or SVG file can never render on the
 * notizen origin: `inline` is honoured only for PDF and raster images (isInlineSafeMime). Cache-Control:
 * no-store is set by proxy.ts for the whole prefix.
 */
export function streamUpstream(upstream: Response, { inline, fallbackName }: { inline: boolean; fallbackName: string }): NextResponse {
  const headers = new Headers({ 'X-Content-Type-Options': 'nosniff' });
  for (const name of PASS_HEADERS) {
    const value = upstream.headers.get(name);
    if (value !== null) {
      headers.set(name, value);
    }
  }

  try {
    const fileName = dispositionFileName(upstream.headers.get('Content-Disposition')) ?? fallbackName;
    const asInline = inline && isInlineSafeMime(upstream.headers.get('Content-Type'), { allowPdf: true });
    headers.set('Content-Disposition', contentDisposition(fileName, { inline: asInline }));
    return new NextResponse(upstream.body, { status: upstream.status, headers });
  } catch (err) {
    // Never leave the upstream connection open behind a failed reply.
    void upstream.body?.cancel();
    throw err;
  }
}
