'use client';

import { ChevronRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { TODO_SECTION_LABEL } from '@/lib/todoSections';
import { TodoCardRows, type TodoCardListProps } from './TodoCardRows';
import type { TodoSectionKey } from '@/lib/types';

interface InboxLaterSectionProps extends TodoCardListProps {
  section: TodoSectionKey;
}

/** A group of far-off todos in "Eingang": closed at first, sorted by deadline, its drop slots never light up. */
export function InboxLaterSection({ section, ...list }: InboxLaterSectionProps) {
  if (list.todos.length === 0) {
    return null;
  }

  return (
    <Collapsible>
      <CollapsibleTrigger asChild>
        {/* `group` belongs here, not on the root: the cards reveal their delete button on
            group-hover, so a group around them would show all of them at once. */}
        <Button size="sm" variant="ghost" className="group w-full justify-start text-xs text-muted-foreground">
          <ChevronRight className="transition-transform group-data-[state=open]:rotate-90" />
          <span>{TODO_SECTION_LABEL[section]}</span>
          <span className="ml-auto tabular-nums">{list.todos.length}</span>
        </Button>
      </CollapsibleTrigger>
      <CollapsibleContent>
        <TodoCardRows {...list} />
      </CollapsibleContent>
    </Collapsible>
  );
}
