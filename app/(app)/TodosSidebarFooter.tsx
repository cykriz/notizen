'use client';

import { useSyncExternalStore } from 'react';
import { Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { SidebarFooter } from '@/components/ui/sidebar';
import { TODOS_OVERVIEW_LABEL, TRASH_LABEL } from '@/lib/constants';
import { cn } from '@/lib/utils';
import { SIDEBAR_FOOTER_ACTION } from './sidebarIconStyles';
import { TrashOffIcon } from './TrashOffIcon';
import { todosViewStore } from './todosViewStore';

export function TodosSidebarFooter() {
  const view = useSyncExternalStore(
    todosViewStore.subscribe,
    todosViewStore.getSnapshot,
    todosViewStore.getServerSnapshot,
  );
  const toTrash = view !== 'trash';

  return (
    <SidebarFooter>
      <div className="flex items-center gap-1">
        <Button
          size="sm"
          variant="ghost"
          className={cn('group flex-1 justify-start has-[>span]:px-2.5', SIDEBAR_FOOTER_ACTION)}
          onClick={() => {
            todosViewStore.set(toTrash ? 'trash' : 'overview');
          }}
        >
          {toTrash ? <Trash2 /> : <TrashOffIcon />}
          {toTrash ? TRASH_LABEL : TODOS_OVERVIEW_LABEL}
        </Button>
      </div>
    </SidebarFooter>
  );
}
