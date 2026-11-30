'use client';

import { FailedSyncDialog } from '@/app/(app)/FailedSyncDialog';
import { useData } from '@/app/(app)/dataContext';
import { SIDEBAR_HEADER_ICON } from '@/app/(app)/sidebarIconStyles';
import { Button } from '@/components/ui/button';
import {
  FAILED_SYNC_OPEN_LABEL,
  failedSyncIndicatorTitle,
} from '@/lib/failedSyncConstants';
import {
  SYNC_DONE_TITLE,
  SYNC_ERROR_FLASH_MS,
  SYNC_ERROR_TITLE,
  SYNC_DONE_FLASH_MS,
  SYNC_IDLE_LABEL,
  SYNC_IDLE_TITLE,
  SYNC_OFFLINE_TITLE,
  SYNC_PENDING_LABEL,
  SYNC_PENDING_TITLE,
} from '@/lib/syncStatusConstants';
import { Cloud, CloudAlert, CloudCheck, CloudOff, CloudUpload, RefreshCcw } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';

// Button merges className via cn(), so the shared tokens override its own size-9 and hover.
const SYNC_BUTTON_CLASS = `${SIDEBAR_HEADER_ICON} hover:bg-sidebar-accent hover:text-sidebar-accent-foreground`;

export function SyncStatusIndicator() {
  const { isOnline, hasPendingSync, failedSyncCount, syncNow, reseedFromQueues } = useData();
  const [syncing, setSyncing] = useState(false);
  const [refreshError, setRefreshError] = useState(false);
  const [refreshDone, setRefreshDone] = useState(false);
  const [failedOpen, setFailedOpen] = useState(false);
  // One timer for both flashes — they are mutually exclusive, and a shared
  // handle is what guarantees a later result clears the earlier one's reset.
  const flashTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (flashTimer.current) {
        clearTimeout(flashTimer.current);
      }
    };
  }, []);

  // One handler for both interactive branches: syncNow pushes the outbox first
  // and then pulls, so an empty queue makes it a plain refresh.
  const handleSync = useCallback(async () => {
    setSyncing(true);
    setRefreshError(false);
    setRefreshDone(false);
    if (flashTimer.current) {
      clearTimeout(flashTimer.current);
    }

    try {
      await syncNow();
      setRefreshDone(true);
      flashTimer.current = setTimeout(() => {
        setRefreshDone(false);
      }, SYNC_DONE_FLASH_MS);
    } catch {
      setRefreshError(true);
      flashTimer.current = setTimeout(() => {
        setRefreshError(false);
      }, SYNC_ERROR_FLASH_MS);
    } finally {
      setSyncing(false);
    }
  }, [syncNow]);

  function buttonTitle() {
    if (refreshError) {
      return SYNC_ERROR_TITLE;
    }

    if (refreshDone) {
      return SYNC_DONE_TITLE;
    }

    return hasPendingSync ? SYNC_PENDING_TITLE : SYNC_IDLE_TITLE;
  }

  // The one place the icon precedence lives: in progress beats error beats
  // just-finished beats unsent work beats resting.
  function renderIcon() {
    if (syncing) {
      return <RefreshCcw className="text-muted-foreground animate-spin direction-reverse" />;
    }

    if (refreshError) {
      return <CloudAlert className="text-destructive" />;
    }

    if (refreshDone) {
      return <CloudCheck className="text-muted-foreground" />;
    }

    if (hasPendingSync) {
      return <CloudUpload className="text-muted-foreground animate-pulse" />;
    }

    return <Cloud className="text-muted-foreground" />;
  }

  // Dialog is rendered alongside every branch so its close animation completes
  // even after failedSyncCount drops to 0 and the indicator switches branches.
  const dialog = (
    <FailedSyncDialog
      open={failedOpen}
      onOpenChange={setFailedOpen}
      onEmptied={() => {
        // header has no current sidebar path to reset
      }}
    />
  );

  // Failed entries win over the offline branch. The old order returned an inert
  // CloudOff first, hiding the unsynced changes exactly when inspecting them
  // matters most — the dialog is localStorage-only and works fully offline.
  // One icon carries both states (a second one would crowd the header strip).
  if (failedSyncCount > 0) {
    return (
      <>
        <Button
          variant="ghost"
          size="icon"
          onClick={() => {
            // Re-read the queues before opening: the count is React state, the dialog
            // reads localStorage fresh. Without this the two can contradict each other
            // — a red icon over an empty inspector — whenever the queues were emptied
            // outside this tab.
            reseedFromQueues();
            setFailedOpen(true);
          }}
          aria-label={FAILED_SYNC_OPEN_LABEL}
          title={failedSyncIndicatorTitle(failedSyncCount, isOnline)}
          className={SYNC_BUTTON_CLASS}
        >
          {isOnline ? (
            <CloudAlert className="text-destructive" />
          ) : (
            <CloudOff className="text-destructive" />
          )}
        </Button>
        {dialog}
      </>
    );
  }

  if (!isOnline) {
    return (
      <>
        <span title={SYNC_OFFLINE_TITLE} className={SIDEBAR_HEADER_ICON}>
          <CloudOff className="text-muted-foreground" />
        </span>
        {dialog}
      </>
    );
  }

  // Pending and idle share one button — they differ only in label, title and the
  // resting icon. The pending branch used to be an inert <span>, i.e. the icon
  // stopped being clickable exactly when there was unsent work.
  return (
    <>
      <Button
        variant="ghost"
        size="icon"
        disabled={syncing}
        onClick={handleSync}
        aria-label={hasPendingSync ? SYNC_PENDING_LABEL : SYNC_IDLE_LABEL}
        title={buttonTitle()}
        className={SYNC_BUTTON_CLASS}
      >
        {renderIcon()}
      </Button>
      {dialog}
    </>
  );
}
