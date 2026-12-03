'use client';

import { usePathname, useRouter } from 'next/navigation';
import { ConfirmDeleteDialog } from '@/components/ConfirmDeleteDialog';
import { useData } from './dataContext';

interface DeleteNoteDialogProps {
  noteId: string;
  noteTitle: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function DeleteNoteDialog({ noteId, noteTitle, open, onOpenChange }: DeleteNoteDialogProps) {
  const { deleteNote } = useData();
  const router = useRouter();
  const pathname = usePathname();

  return (
    <ConfirmDeleteDialog
      open={open}
      onOpenChange={onOpenChange}
      title="Notiz löschen?"
      description={
        <>
          &quot;{noteTitle}&quot; wird mit allen Anhängen in den Papierkorb verschoben und kann dort
          wiederhergestellt werden.
        </>
      }
      confirmLabel="In den Papierkorb"
      onConfirm={async () => {
        await deleteNote(noteId);
        if (pathname !== '/notes') {
          router.push('/notes');
        }
      }}
    />
  );
}
