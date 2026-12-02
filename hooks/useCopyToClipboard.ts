'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { FEEDBACK_FLASH_MS } from '@/lib/constants';

interface UseCopyToClipboardResult {
  copiedKey: string | null;
  // A promise value is for text that is not known yet when the click happens.
  copy: (key: string, value: string | Promise<string>) => Promise<boolean>;
  reset: () => void;
}

export function useCopyToClipboard(resetMs = FEEDBACK_FLASH_MS): UseCopyToClipboardResult {
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (timer.current) {
        clearTimeout(timer.current);
      }
    };
  }, []);

  const copy = useCallback(
    async (key: string, value: string | Promise<string>): Promise<boolean> => {
      // Spec types navigator.clipboard as always present, but it's undefined
      // in non-secure contexts (HTTP, older browsers).
      if (!('clipboard' in navigator)) {
        // Nothing will await a pending value here — keep its rejection handled.
        if (typeof value !== 'string') {
          value.catch(() => undefined);
        }

        return false;
      }

      try {
        if (typeof value === 'string') {
          await navigator.clipboard.writeText(value);
        } else if (typeof ClipboardItem === 'undefined') {
          await navigator.clipboard.writeText(await value);
        } else {
          // Handing the clipboard the pending text keeps the write inside the
          // user gesture (Safari); writeText after an await would be rejected.
          const blob = value.then((text) => new Blob([text], { type: 'text/plain' }));
          await navigator.clipboard.write([new ClipboardItem({ 'text/plain': blob })]);
        }

        setCopiedKey(key);
        if (timer.current) {
          clearTimeout(timer.current);
        }

        timer.current = setTimeout(() => {
          setCopiedKey(null);
          timer.current = null;
        }, resetMs);
        return true;
      } catch (err) {
        console.error(err);
        return false;
      }
    },
    [resetMs],
  );

  const reset = useCallback(() => {
    setCopiedKey(null);
    if (timer.current) {
      clearTimeout(timer.current);
      timer.current = null;
    }
  }, []);

  return { copiedKey, copy, reset };
}
