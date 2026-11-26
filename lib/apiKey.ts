import crypto from 'crypto';
import { API_KEY_ENV, API_KEY_MIN_LENGTH, API_USER_ENV } from './apiKeyConstants';
import { getUser } from './users';

function digest(value: string): Buffer {
  return crypto.createHash('sha256').update(value).digest();
}

/**
 * The user an API key token belongs to, or null. The Authorization header is
 * parsed only in lib/requestAuth.ts; this receives the bare token.
 *
 * Off (null) when the key env is unset or shorter than API_KEY_MIN_LENGTH. A set
 * but unusable configuration logs, so it does not hide behind a silent 401.
 */
export async function resolveApiKeyUser(token: string): Promise<string | null> {
  const configured = process.env[API_KEY_ENV] ?? '';
  if (configured === '') {
    return null;
  }

  if (configured.length < API_KEY_MIN_LENGTH) {
    console.error(`${API_KEY_ENV} is shorter than ${String(API_KEY_MIN_LENGTH)} characters; API key access is off`);
    return null;
  }

  // Compare fixed-length digests: timingSafeEqual needs equal lengths, and
  // hashing first keeps the key length out of the timing as well.
  if (!crypto.timingSafeEqual(digest(token), digest(configured))) {
    return null;
  }

  const username = process.env[API_USER_ENV] ?? '';
  const user = username === '' ? null : await getUser(username);
  if (user === null) {
    console.error(`${API_USER_ENV} is empty or names an unknown user; API key access is off`);
    return null;
  }

  return user.username;
}
