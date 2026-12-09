'use client';

import { NOTE_DRAG_MIME } from '@/lib/constants';
import { useEffect, useState } from 'react';

/**
 * True while a note row is being dragged anywhere in the app — lets drop targets that do not
 * look like folders (the breadcrumb's back button) announce themselves before the pointer
 * reaches them.
 *
 * Listens on the document, so no prop has to travel from NoteListItem. `drop` resets as well
 * as `dragend`: a successful move removes the dragged row from the list, and an unmounted
 * source never delivers its `dragend` to the document.
 */
export function useNoteDragActive(): boolean {
  const [active, setActive] = useState(false);

  useEffect(() => {
    const start = (e: DragEvent) => {
      if (e.dataTransfer?.types.includes(NOTE_DRAG_MIME) === true) {
        setActive(true);
      }
    };
    const stop = () => {
      setActive(false);
    };
    document.addEventListener('dragstart', start);
    document.addEventListener('dragend', stop);
    document.addEventListener('drop', stop);
    return () => {
      document.removeEventListener('dragstart', start);
      document.removeEventListener('dragend', stop);
      document.removeEventListener('drop', stop);
    };
  }, []);

  return active;
}
