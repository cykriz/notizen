'use client';

import { useMemo } from 'react';
import { ConfirmDeleteDialog } from '@/components/ConfirmDeleteDialog';
import { stripFolderTags } from '@/lib/offlineTagFolder';
import { getNotesUnderPath } from '@/lib/tagTree';
import { useData } from './dataContext';

interface DeleteTagFolderDialogProps {
  path: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onDeleted: () => void;
}

function notesLabel(count: number): string {
  return count === 1 ? 'Notiz' : 'Notizen';
}

export function DeleteTagFolderDialog({ path, open, onOpenChange, onDeleted }: DeleteTagFolderDialogProps) {
  const { notes, deleteTagFolder } = useData();

  const { affectedCount, fullyDeletedCount, strippedCount } = useMemo(() => {
    if (!open) {
      return { affectedCount: 0, fullyDeletedCount: 0, strippedCount: 0 };
    }

    const affected = getNotesUnderPath(notes, path);
    let fullyDeleted = 0;
    for (const note of affected) {
      if (stripFolderTags(note.tags, path).length === 0) {
        fullyDeleted++;
      }
    }
    return {
      affectedCount: affected.length,
      fullyDeletedCount: fullyDeleted,
      strippedCount: affected.length - fullyDeleted,
    };
  }, [open, notes, path]);

  const isEmpty = affectedCount === 0;

  return (
    <ConfirmDeleteDialog
      open={open}
      onOpenChange={onOpenChange}
      title="Ordner löschen?"
      description={
        isEmpty ? (
          <>Der Ordner &raquo;{path}&laquo; enthält keine Notizen.</>
        ) : (
          <>
            Der Ordner &raquo;{path}&laquo; enthält {affectedCount} {notesLabel(affectedCount)}.{' '}
            {fullyDeletedCount > 0 && (
              <>
                {fullyDeletedCount} {notesLabel(fullyDeletedCount)}{' '}
                {fullyDeletedCount === 1 ? 'wird' : 'werden'} vollständig gelöscht
                {strippedCount > 0 ? ', ' : '.'}
              </>
            )}
            {strippedCount > 0 && (
              <>
                {strippedCount} {notesLabel(strippedCount)}{' '}
                {strippedCount === 1 ? 'behält' : 'behalten'} die übrigen Tags.
              </>
            )}
          </>
        )
      }
      confirmLabel="Endgültig löschen"
      disabled={isEmpty}
      describeError={(err) => (err instanceof Error ? err.message : 'Fehler beim Löschen des Ordners')}
      onConfirm={async () => {
        await deleteTagFolder(path);
        onDeleted();
        onOpenChange(false);
      }}
    />
  );
}
