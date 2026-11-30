'use client';

import { Sidebar, useSidebar } from '@/components/ui/sidebar';
import { useFinePointer } from '@/hooks/useFinePointer';
import { useGlobalShortcut } from '@/hooks/useGlobalShortcut';
import { useSwipeBack } from '@/hooks/useSwipeBack';
import { FAILED_SYNC_TAG, SYNC_ENTITY } from '@/lib/constants';
import { SHORTCUT } from '@/lib/globalShortcuts';
import { DOCUMENTS_PATH, NOTES_PATH, TODOS_PATH } from '@/lib/pathConstants';
import { parentTagPath } from '@/lib/tagTree';
import { usePathname, useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { AppSidebarBody } from './AppSidebarBody';
import { AppSidebarHeader } from './AppSidebarHeader';
import { CreateTagFolderDialog } from './CreateTagFolderDialog';
import { DocumentsSidebar } from './documents/DocumentsSidebar';
import { currentFolderStore, folderTags } from './currentFolderStore';
import { useData } from './dataContext';
import { withFailedSyncTag } from './failedSyncTag';
import { isTabActive } from './navTabs';
import { NotesSidebarFooter } from './NotesSidebarFooter';
import { PinnedNotesGroup } from './PinnedNotesGroup';
import { SharedNotesEntry } from './SharedNotesEntry';
import { TagNavigation } from './TagNavigation';
import { TodosSidebarFooter } from './TodosSidebarFooter';
import { useCreateNote } from './useCreateNote';
import { useFailedEntityIds } from './useFailedEntityIds';
import { useNoteSelection } from './useNoteSelection';
import { useSidebarChrome } from './useSidebarChrome';
import { useSidebarDoubleClick } from './useSidebarDoubleClick';
import { useTagStateSync } from './useTagStateSync';
import { viewStore } from './viewStore';

interface AppSidebarProps {
  // The API key's tag scope for this user, '' when none (lib/apiScope.ts getUiTagScope).
  apiTagScope: string;
  paperlessEnabled: boolean;
}

export function AppSidebar({ apiTagScope, paperlessEnabled }: AppSidebarProps) {
  const { notes, todos, refreshFromServer } = useData();
  const { isMobile } = useSidebar();
  const finePointer = useFinePointer();
  const pathname = usePathname();
  const router = useRouter();
  const isTodos = isTabActive(TODOS_PATH, pathname);

  // Augment notes with the synthetic FAILED_SYNC_TAG for sidebar display only.
  // useTagStateSync gets the un-augmented `notes` so opening a failed-sync note
  // never auto-jumps the sidebar into the sync-fehler folder.
  const failedNoteIds = useFailedEntityIds(SYNC_ENTITY.NOTE);
  const displayNotes = useMemo(() => withFailedSyncTag(notes, failedNoteIds), [notes, failedNoteIds]);

  const { currentTagPath, setCurrentTagPath, noteId } = useTagStateSync({ notes, failedNoteIds, pathname });
  const view = useSyncExternalStore(viewStore.subscribe, viewStore.getSnapshot, viewStore.getServerSnapshot);
  const { pending, createNoteWithTags, createTagFolder } = useCreateNote();
  const [folderOpen, setFolderOpen] = useState(false);
  const selection = useNoteSelection();

  // Folder = tag prefix; never create under the synthetic sync-fehler folder.
  const folderParent = currentTagPath !== '' && currentTagPath !== FAILED_SYNC_TAG ? currentTagPath : '';

  // Publish it for the command palette, which creates into the same folder this button does.
  // In an effect, not during render: a store write there would notify subscribers mid-render.
  // No cleanup — AppSidebar stays mounted for the whole (app) route.
  useEffect(() => {
    currentFolderStore.set(folderParent);
  }, [folderParent]);

  // Pinned rows, tag folders, and who owns the boundary above the tag navigator.
  const { pinnedNotes, tagChildren, hasTagNav } = useSidebarChrome({
    notes,
    displayNotes,
    currentTagPath,
    apiTagScope,
    tagView: !isTodos && view === 'tags',
  });

  const [swipeEl, setSwipeEl] = useState<HTMLDivElement | null>(null);
  const handleTagBack = useCallback(() => {
    setCurrentTagPath(parentTagPath(currentTagPath));
  }, [currentTagPath, setCurrentTagPath]);
  useSwipeBack(swipeEl, handleTagBack, isMobile && !isTodos && view === 'tags' && currentTagPath !== '');

  const handleFolderDeleted = useCallback(() => {
    handleTagBack();
    if (noteId !== null && !notes.some((n) => n.id === noteId)) {
      router.push(NOTES_PATH);
    }
  }, [handleTagBack, noteId, notes, router]);

  const handleCreate = useCallback(() => {
    createNoteWithTags(folderTags(folderParent));
  }, [createNoteWithTags, folderParent]);

  const handleCreateFolder = useCallback(
    (folderName: string) => {
      createTagFolder(folderParent !== '' ? `${folderParent}/${folderName}` : folderName);
    },
    [createTagFolder, folderParent],
  );

  const handleSidebarDoubleClick = useSidebarDoubleClick(handleCreate);

  useGlobalShortcut(SHORTCUT.VIEW_NOTES, () => {
    router.push(NOTES_PATH);
  });

  useGlobalShortcut(SHORTCUT.VIEW_TODOS, () => {
    router.push(TODOS_PATH);
  });

  const header = <AppSidebarHeader paperlessEnabled={paperlessEnabled} pathname={pathname} onTabClick={refreshFromServer} />;
  // "Dokumente" swaps the whole body: the sidebar lists paperless documents, not notes.
  if (paperlessEnabled && isTabActive(DOCUMENTS_PATH, pathname)) {
    return <DocumentsSidebar header={header} />;
  }

  return (
    <Sidebar variant="floating">
      {header}

      <div
        ref={setSwipeEl}
        onDoubleClick={isTodos || view === 'trash' || !finePointer ? undefined : handleSidebarDoubleClick}
        className="flex min-h-0 flex-1 flex-col gap-2"
      >
        <SharedNotesEntry
          hidden={isTodos || view === 'trash'}
          separator={pinnedNotes.length > 0 || !hasTagNav}
        />

        {!isTodos && view !== 'trash' && pinnedNotes.length > 0 && (
          <PinnedNotesGroup notes={pinnedNotes} separator={!hasTagNav} />
        )}

        {!isTodos && view === 'tags' && (
          <TagNavigation
            notes={displayNotes}
            childNodes={tagChildren}
            apiTagScope={apiTagScope}
            currentPath={currentTagPath}
            setCurrentPath={setCurrentTagPath}
            onFolderDeleted={handleFolderDeleted}
            exitSelection={selection.exitSelection}
          />
        )}

        <AppSidebarBody
          isTodos={isTodos}
          view={view}
          notes={displayNotes}
          todos={todos}
          currentTagPath={currentTagPath}
          handleCreate={handleCreate}
          pending={pending}
          selection={selection}
        />
      </div>

      {isTodos ? (
        <TodosSidebarFooter />
      ) : (
        <NotesSidebarFooter
          view={view}
          handleCreate={handleCreate}
          onCreateFolder={() => {
            setFolderOpen(true);
          }}
          pending={pending}
          selection={selection}
          currentTagPath={currentTagPath}
        />
      )}

      <CreateTagFolderDialog
        parentPath={folderParent}
        open={folderOpen}
        onOpenChange={setFolderOpen}
        onCreate={handleCreateFolder}
      />
    </Sidebar>
  );
}
