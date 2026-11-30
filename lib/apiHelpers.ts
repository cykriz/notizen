import { NextResponse } from 'next/server';
import type { z } from 'zod';
import { NotFoundError } from './fsHelpers';
import { UnauthorizedError } from './auth';
import { ScopeInputError } from './apiScope';
import { PaperlessError } from './paperlessClient';

/** Extract a human-readable message from an unknown caught value. */
export function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : 'Unknown error';
}

/**
 * Return a JSON error response. NotFoundError → 404, UnauthorizedError → 401,
 * ScopeInputError → 400, PaperlessError → its own status (its message is fixed).
 */
export function errorResponse(err: unknown): NextResponse {
  const message = errorMessage(err);
  let status = 500;
  if (err instanceof PaperlessError) {
    status = err.status;
  } else if (err instanceof NotFoundError) {
    status = 404;
  } else if (err instanceof UnauthorizedError) {
    status = 401;
  } else if (err instanceof ScopeInputError) {
    status = 400;
  }

  return NextResponse.json({ error: message }, { status });
}

/** Format Zod validation errors into a single comma-separated string. */
export function formatZodError(error: z.ZodError): string {
  return error.issues.map((i) => i.message).join(', ');
}

/**
 * The current entity when it differs from the version the client expects
 * (`X-Expected-UpdatedAt`), else null. No header → no check. The caller answers 409
 * with it as `serverVersion`.
 */
export async function findConflict<T extends { updatedAt: string }>(
  expectedUpdatedAt: string | undefined,
  getCurrent: () => Promise<T | null>,
): Promise<T | null> {
  if (expectedUpdatedAt === undefined) {
    return null;
  }

  const current = await getCurrent();
  return current !== null && current.updatedAt !== expectedUpdatedAt ? current : null;
}

/** Idempotent delete: a NotFoundError counts as done; anything else propagates. */
export async function ignoreNotFound(deleteFn: () => Promise<void>): Promise<void> {
  try {
    await deleteFn();
  } catch (err) {
    if (!(err instanceof NotFoundError)) {
      throw err;
    }
  }
}
