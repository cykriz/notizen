import { afterAll, afterEach, beforeAll, describe, expect, spyOn, test } from 'bun:test';

import fs from 'fs/promises';
import path from 'path';
import { API_KEY_ENV, API_USER_ENV, AUTH_VIA } from './apiKeyConstants';
import { resolveApiKeyUser } from './apiKey';
import { resolveRequestAuth } from './requestAuth';
import { createSessionCookie } from './sessionCookie';
import { createUser, getUser } from './users';

const KEY = 'k'.repeat(40);

describe('API key and request auth', () => {
  const originalRoot = process.env.NOTES_ROOT;
  const testRoot = path.join(process.cwd(), `.test-requestauth-${String(Date.now())}`);
  let cookie = '';

  beforeAll(async () => {
    process.env.NOTES_ROOT = testRoot;
    await createUser('alice', 'password123');
    const user = await getUser('alice');
    cookie = await createSessionCookie('alice', user?.hash ?? '');
  });

  afterEach(() => {
    process.env[API_KEY_ENV] = '';
    process.env[API_USER_ENV] = '';
  });

  afterAll(async () => {
    if (originalRoot === undefined) {
      delete process.env.NOTES_ROOT;
    } else {
      process.env.NOTES_ROOT = originalRoot;
    }

    await fs.rm(testRoot, { recursive: true, force: true });
  });

  function configure(key = KEY, user = 'alice'): void {
    process.env[API_KEY_ENV] = key;
    process.env[API_USER_ENV] = user;
  }

  describe('resolveApiKeyUser', () => {
    test('off when the key env is unset', async () => {
      expect(await resolveApiKeyUser(KEY)).toBeNull();
    });

    test('off, with a log, when the key is too short', async () => {
      configure('short');
      const log = spyOn(console, 'error').mockImplementation(() => undefined);
      expect(await resolveApiKeyUser('short')).toBeNull();
      expect(log).toHaveBeenCalledTimes(1);
      log.mockRestore();
    });

    test('wrong key → null, right key → user', async () => {
      configure();
      expect(await resolveApiKeyUser('x'.repeat(40))).toBeNull();
      expect(await resolveApiKeyUser(KEY)).toBe('alice');
    });

    test('unknown user → null, with a log', async () => {
      configure(KEY, 'nobody');
      const log = spyOn(console, 'error').mockImplementation(() => undefined);
      expect(await resolveApiKeyUser(KEY)).toBeNull();
      expect(log).toHaveBeenCalledTimes(1);
      log.mockRestore();
    });
  });

  describe('resolveRequestAuth', () => {
    test('cookie only → COOKIE', async () => {
      expect(await resolveRequestAuth(null, cookie)).toEqual({ username: 'alice', via: AUTH_VIA.COOKIE });
    });

    test('valid Bearer → API_KEY', async () => {
      configure();
      expect(await resolveRequestAuth(`Bearer ${KEY}`, undefined)).toEqual({ username: 'alice', via: AUTH_VIA.API_KEY });
    });

    test('the scheme is case-insensitive', async () => {
      configure();
      expect(await resolveRequestAuth(`bearer ${KEY}`, undefined)).toEqual({ username: 'alice', via: AUTH_VIA.API_KEY });
    });

    test('Bearer wins over the cookie: a wrong key fails even with a valid cookie', async () => {
      configure();
      expect(await resolveRequestAuth('Bearer wrong', cookie)).toBeNull();
    });

    test('a non-Bearer Authorization header is ignored and the cookie decides', async () => {
      expect(await resolveRequestAuth('Basic dXNlcjpwdw==', cookie)).toEqual({ username: 'alice', via: AUTH_VIA.COOKIE });
    });

    test('no header and no cookie → null', async () => {
      expect(await resolveRequestAuth(null, undefined)).toBeNull();
    });
  });
});
