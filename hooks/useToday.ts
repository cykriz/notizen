import { useSyncExternalStore } from 'react';
import { todayIso } from '@/lib/todoDue';

const CHECK_INTERVAL_MS = 60_000;

function subscribe(onChange: () => void): () => void {
  const timer = setInterval(onChange, CHECK_INTERVAL_MS);
  // Timers are throttled or frozen in a background tab.
  document.addEventListener('visibilitychange', onChange);
  return () => {
    clearInterval(timer);
    document.removeEventListener('visibilitychange', onChange);
  };
}

/**
 * Today as `YYYY-MM-DD`, `null` during SSR and hydration (rule: hooks/useClientMounted.ts).
 * The snapshot is a string, so the minute check re-renders only when the day changes.
 */
export function useToday(): string | null {
  return useSyncExternalStore(subscribe, () => todayIso(), () => null);
}
