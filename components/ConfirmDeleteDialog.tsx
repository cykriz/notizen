'use client';

import { useState, type ReactNode } from 'react';
import { Loader2, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

interface ConfirmDeleteDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: ReactNode;
  confirmLabel: string;
  // Resolves when done; the caller closes the dialog or navigates away.
  onConfirm: () => Promise<void>;
  disabled?: boolean;
  // Text shown under the description when onConfirm rejects. Without it the
  // failure is only logged.
  describeError?: (err: unknown) => string;
}

// The one skeleton for destructive confirmations: cancel + destructive button
// with a pending spinner, and an optional error line.
export function ConfirmDeleteDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel,
  onConfirm,
  disabled = false,
  describeError,
}: ConfirmDeleteDialogProps) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleConfirm = () => {
    setError(null);
    setPending(true);
    void onConfirm()
      .catch((err: unknown) => {
        console.error(err);
        if (describeError) {
          setError(describeError(err));
        }
      })
      .finally(() => {
        setPending(false);
      });
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        // A stale failure must not greet the next confirmation (AttachmentList
        // reuses one dialog for every attachment).
        setError(null);
        onOpenChange(next);
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>
            {description}
            {error !== null && <span className="mt-2 block text-sm text-destructive">{error}</span>}
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <DialogClose asChild>
            <Button variant="outline">Abbrechen</Button>
          </DialogClose>
          <Button variant="destructive" onClick={handleConfirm} disabled={pending || disabled} autoFocus>
            {pending ? <Loader2 className="animate-spin" /> : <Trash2 />}
            {confirmLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
