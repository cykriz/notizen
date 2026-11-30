// Client-safe media detection — no `fs`/`path` imports so this can be bundled
// into the browser (used by the markdown preview renderer). The server-side
// `guessMimeType` (lib/fsHelpers.ts) imports these lists so the supported
// audio/video extensions live in exactly one place.

export type MediaKind = 'audio' | 'video';

export const AUDIO_EXTENSIONS = ['.mp3', '.wav', '.ogg', '.flac', '.aac', '.m4a'] as const;
export const VIDEO_EXTENSIONS = ['.mp4', '.mov', '.webm'] as const;

function extname(filename: string): string {
  const dot = filename.lastIndexOf('.');
  return dot === -1 ? '' : filename.slice(dot).toLowerCase();
}

/** Returns the media kind for a filename based on its extension, or null. */
export function mediaKindForFilename(filename: string): MediaKind | null {
  const ext = extname(filename);
  if ((AUDIO_EXTENSIONS as readonly string[]).includes(ext)) {
    return 'audio';
  }

  if ((VIDEO_EXTENSIONS as readonly string[]).includes(ext)) {
    return 'video';
  }

  return null;
}

/**
 * Images render inline in the note body; everything else is listed under the
 * editor. One predicate for both sides, so the sidebar count and the list
 * cannot drift apart.
 */
export function isImageMime(mimeType: string): boolean {
  return mimeType.startsWith('image/');
}

// Raster images a browser may render inline on the notizen origin. Everything else
// (HTML, SVG, unknown) is served as an attachment so it can never run as a page here.
const INLINE_SAFE_MIMES: readonly string[] = ['image/png', 'image/jpeg', 'image/gif', 'image/webp'];

/**
 * The one rule for "may this Content-Type render inline on our origin". Parameters
 * (`; charset=…`) and case are ignored. PDF is an explicit opt-in: the paperless
 * preview needs it, the public share route (which sends a CSP sandbox Chrome would
 * refuse a PDF under) does not take it.
 */
export function isInlineSafeMime(contentType: string | null, { allowPdf = false }: { allowPdf?: boolean } = {}): boolean {
  const type = (contentType ?? '').split(';')[0].trim().toLowerCase();
  return INLINE_SAFE_MIMES.includes(type) || (allowPdf && type === 'application/pdf');
}
