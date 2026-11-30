import { SW_MSG_CLEAR_AUTH_CACHES } from '@/lib/constants';
import { postToServiceWorker } from '@/lib/swMessage';

/**
 * Purges the user's cached pages on the /login mount — the one page every session
 * end lands on. Addresses the active worker via `serviceWorker.ready`, so it lands
 * even when the page is not controlled. Idempotent: the SW purge runs inside
 * waitUntil either way.
 */
export async function clearSwCachesWhenReady(): Promise<void> {
  await postToServiceWorker({ type: SW_MSG_CLEAR_AUTH_CACHES });
}
