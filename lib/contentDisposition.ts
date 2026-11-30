/**
 * The Content-Disposition header value for an attachment download.
 *
 * Per RFC 6266: legacy `filename=` carries display chars in a quoted string;
 * modern `filename*` (RFC 5987) is percent-encoded UTF-8 and wins on browsers
 * that support it. The legacy part must stay a valid header value (a ByteString):
 * `\` and `"`, control characters (CR/LF included) and anything beyond Latin-1
 * (an en dash, €, emoji) become `_` there — `Headers.set` would throw on them,
 * turning the download into a 500. The real name survives in `filename*`.
 */
export function contentDisposition(fileName: string, { inline }: { inline: boolean }): string {
  const safeFilename = fileName.replace(/[\\"\u0000-\u001f\u007f]|[^\u0000-\u00ff]/gu, '_');
  const encoded = encodeURIComponent(fileName);
  return `${inline ? 'inline' : 'attachment'}; filename="${safeFilename}"; filename*=UTF-8''${encoded}`;
}
