import { readStoredOneOf, writeLocal } from '@/lib/localStorageState';

/**
 * A `useSyncExternalStore`-compatible store for one persisted choice out of `values`.
 * The allowlist doubles as the validator, so a stale or foreign localStorage value
 * falls back instead of leaking an unknown string into the UI.
 */
export function createStoredChoiceStore<T extends string>(key: string, values: readonly T[], fallback: T) {
  const listeners = new Set<() => void>();
  // Guarded read: this runs at module evaluation of the caller, so an unguarded
  // localStorage access would throw on import with storage disabled.
  let snapshot: T = readStoredOneOf(key, values, fallback);

  const subscribe = (cb: () => void) => {
    listeners.add(cb);

    return () => {
      listeners.delete(cb);
    };
  };

  const getSnapshot = (): T => snapshot;

  const getServerSnapshot = (): T => fallback;

  const set = (v: T) => {
    snapshot = v;
    writeLocal(key, v);
    for (const cb of listeners) {
      cb();
    }
  };

  return { subscribe, getSnapshot, getServerSnapshot, set };
}
