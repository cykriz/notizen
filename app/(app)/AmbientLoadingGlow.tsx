'use client';

import { usePathname } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { TODOS_PATH } from '@/lib/pathConstants';
import { cn } from '@/lib/utils';
import { isTabActive } from './navTabs';
import { useLoadingPulseTick, useNavigationLoadingPending } from './navigationLoading';

// Cached navigations settle faster than the fade-in, so each start holds the glow this long,
// or it would never show.
// Tuned with the orbit duration in ambient-glow.css.
const MIN_VISIBLE_MS = 1600;
// Keeps turning while it fades back (mobile); equals the mobile transition in ambient-glow.css.
const SETTLE_MS = 1000;

// Only navigations get `is-loading`; pulses (todo changes) stay subtle.
type HoldKind = 'navigation' | 'pulse';

/** Corner loading glow: orbits while a navigation is pending and for one hold after each pulse. */
export function AmbientLoadingGlow() {
  const pending = useNavigationLoadingPending();
  const tick = useLoadingPulseTick();
  const onTodos = isTabActive(TODOS_PATH, usePathname());
  const [holding, setHolding] = useState<HoldKind | null>(null);
  const [settling, setSettling] = useState(false);
  const wasActiveRef = useRef(false);
  const showRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hideRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Not cleared when `pending` drops: the hold must outlive it.
  const startHold = useCallback((kind: HoldKind) => {
    if (hideRef.current) {
      clearTimeout(hideRef.current);
    }

    showRef.current = setTimeout(() => {
      // A pulse never downgrades a navigation hold.
      setHolding((prev) => (prev === 'navigation' ? prev : kind));
    }, 0);
    hideRef.current = setTimeout(() => {
      hideRef.current = null;
      setHolding(null);
    }, MIN_VISIBLE_MS);
  }, []);

  useEffect(() => {
    if (pending) {
      startHold('navigation');
    }
  }, [pending, startHold]);

  useEffect(() => {
    if (tick > 0) {
      startHold('pulse');
    }
  }, [tick, startHold]);

  const active = pending || holding !== null;

  // Settle only on an active → idle edge, not on mount.
  useEffect(() => {
    if (active) {
      wasActiveRef.current = true;
      return;
    }

    if (!wasActiveRef.current) {
      return;
    }

    wasActiveRef.current = false;
    const start = setTimeout(() => {
      setSettling(true);
    }, 0);
    const end = setTimeout(() => {
      setSettling(false);
    }, SETTLE_MS);
    return () => {
      clearTimeout(start);
      clearTimeout(end);
    };
  }, [active]);

  useEffect(
    () => () => {
      if (showRef.current) {
        clearTimeout(showRef.current);
      }

      if (hideRef.current) {
        clearTimeout(hideRef.current);
      }
    },
    [],
  );

  return <div aria-hidden className={cn('ambient-loading-glow', {
    'is-active': active,
    'is-loading': pending || holding === 'navigation',
    'is-settling': settling,
    'is-todos': onTodos,
  })} />;
}
