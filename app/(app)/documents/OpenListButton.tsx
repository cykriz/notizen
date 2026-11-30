'use client';

import { List } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useSidebar } from '@/components/ui/sidebar';
import { DOCUMENTS_OPEN_LIST } from '@/lib/paperlessConstants';

/**
 * Below lg the document list lives in the sidebar sheet, and the bottom bar has no
 * "Dokumente" tab whose tap would open it — this button is the way back to the list.
 */
export function OpenListButton() {
  const { setOpenMobile } = useSidebar();
  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      // h-10: the same finger height as the icon actions beside it (DocumentActions).
      className="h-10 lg:hidden"
      onClick={() => {
        setOpenMobile(true);
      }}
    >
      <List /> {DOCUMENTS_OPEN_LIST}
    </Button>
  );
}
