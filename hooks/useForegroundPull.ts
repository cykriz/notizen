import { useEffect, useRef } from 'react';

/**
 * Pulls when the app comes back to the foreground, and when it reconnects.
 *
 * Picking a device back up is exactly when another device's edits are due, and the
 * (app) layout never re-renders on its own. The reconnect edge is the other half of
 * the same moment: returning to an app that went to the background offline flips
 * `isOnline` only after useOnlineStatus's own visibility health check, so the
 * visibility pull alone would hit the offline gate and fetch nothing.
 *
 * Never awaited and never reported — a failed background pull is not something the
 * user asked for. Concurrent pulls coalesce inside refreshFromServer.
 */
export function useForegroundPull(isOnline: boolean, refreshFromServer: () => Promise<boolean>) {
  useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        void refreshFromServer();
      }
    };

    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [refreshFromServer]);

  // Edge, not level: isOnline starts true on mount, where the server already
  // rendered fresh lists, so only an offline → online transition pulls.
  const wasOnline = useRef(isOnline);
  useEffect(() => {
    if (isOnline && !wasOnline.current) {
      void refreshFromServer();
    }

    wasOnline.current = isOnline;
  }, [isOnline, refreshFromServer]);
}
