import { createHash } from 'node:crypto';
import type { z } from 'zod';
import { API_VERSION, IF_NONE_MATCH } from './apiKeyConstants';

// Conditional GET for the description routes. A contract that declares the
// If-None-Match header (EtagHeaders, lib/apiSchemas.ts) gets it everywhere at once:
// attach() in lib/apiRoute.ts answers 304 and the spec documents the 304
// (lib/openapiHelpers.ts) — one predicate, so behaviour and docs cannot part.

export const NOT_MODIFIED_DESCRIPTION = 'Not modified: If-None-Match matched the current ETag; no body';
const CACHE_CONTROL = 'private, no-cache';
const HASH_CHARS = 16;

export function hasEtag(contract: { headers?: z.ZodObject }): boolean {
  return contract.headers?.shape[IF_NONE_MATCH] !== undefined;
}

/** API version plus a hash of the exact bytes sent: differs per scope and per view. */
export function etagFor(bytes: ArrayBuffer): string {
  const hash = createHash('sha256').update(new Uint8Array(bytes)).digest('hex').slice(0, HASH_CHARS);
  return `"v${API_VERSION}-${hash}"`;
}

/** RFC 9110 weak comparison over a comma list; `*` matches any current representation. */
export function matchesIfNoneMatch(header: string | undefined, tag: string): boolean {
  if (header === undefined) {
    return false;
  }

  const bare = (value: string) => value.trim().replace(/^W\//, '');
  return header.split(',').some((candidate) => candidate.trim() === '*' || bare(candidate) === bare(tag));
}

/** Tags a 200 with its ETag, or turns it into a body-less 304 when the client's copy is current. */
export async function withEtag(response: Response, ifNoneMatch: string | undefined): Promise<Response> {
  if (response.status !== 200) {
    return response;
  }

  const bytes = await response.arrayBuffer();
  const validators = { ETag: etagFor(bytes), 'Cache-Control': CACHE_CONTROL };
  if (matchesIfNoneMatch(ifNoneMatch, validators.ETag)) {
    return new Response(null, { status: 304, headers: validators });
  }

  const headers = new Headers(response.headers);
  Object.entries(validators).forEach(([name, value]) => {
    headers.set(name, value); 
  });
  return new Response(bytes, { status: 200, headers });
}
