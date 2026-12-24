'use client';

import { useState } from 'react';
import { Loader2, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { DueDateField } from './DueDateField';
import { LinkedNotesField } from './LinkedNotesField';
import { TodoDescriptionField } from './TodoDescriptionField';
import { useData } from '../dataContext';
import { CANCEL_LABEL, CREATE_LABEL, QUADRANT } from '@/lib/constants';
import { TODO_COLUMN, TODO_COLUMN_META, canEnterDo } from '@/lib/todoColumns';
import { inboxRankFor } from '@/lib/todoOrder';
import type { Todo, TodoQuadrant } from '@/lib/fsTodos';
import type { NoteSummary } from '@/lib/types';

interface TodoDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  todo?: Todo;
  defaultQuadrant?: TodoQuadrant;
  defaultTitle?: string;
  notes: NoteSummary[];
}

export function TodoDialog({
  open,
  onOpenChange,
  todo,
  defaultQuadrant,
  defaultTitle,
  notes,
}: TodoDialogProps) {
  const { todos, createTodo, updateTodo, deleteTodo } = useData();
  const isEdit = todo !== undefined;
  // Erledigt is reached by the checkbox or a drop, never by this Select — it writes
  // `quadrant`, and Erledigt has no persisted counterpart.
  const selectableColumns = TODO_COLUMN_META.filter((c) => c.key !== TODO_COLUMN.DONE);
  const doBlocked = !canEnterDo(todos, todo?.id);
  const [title, setTitle] = useState(todo?.title ?? defaultTitle ?? '');
  const [description, setDescription] = useState(todo?.description ?? '');
  // The stored value itself, not its day: a save compares against it below.
  const storedDue = todo?.dueDate ?? '';
  const [dueDate, setDueDate] = useState(storedDue);
  const [quadrant, setQuadrant] = useState<TodoQuadrant>(todo?.quadrant ?? defaultQuadrant ?? QUADRANT.INBOX);
  const [linkedNoteIds, setLinkedNoteIds] = useState<string[]>(todo?.linkedNoteIds ?? []);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const handleSave = () => {
    if (title.trim() === '') {
      return;
    }

    setSaving(true);
    const desc = description.trim() !== '' ? description.trim() : undefined;
    const linked = linkedNoteIds.length > 0 ? linkedNoteIds : undefined;
    const base = { title: title.trim(), quadrant };
    // Sent only when changed here, so a title edit neither rewrites a stored timestamp nor
    // overwrites a deadline another device set meanwhile.
    const due = dueDate === storedDue ? {} : { dueDate: dueDate === '' ? null : dueDate };
    // The edit branch writes no `order`: a todo moved to Eingang through this Select
    // keeps its old rank and returns to where it was. Only a positioned drop and a
    // create decide a position — see lib/todoOrder.ts.
    const action = isEdit
      ? updateTodo(todo.id, { ...base, description: desc ?? null, linkedNoteIds: linked ?? null, ...due })
      : createTodo({ ...base, description: desc, dueDate: dueDate !== '' ? dueDate : undefined, linkedNoteIds: linked, ...inboxRankFor(quadrant, todos) });
    void action
      .then(() => {
        onOpenChange(false);
      })
      .finally(() => {
        setSaving(false);
      });
  };

  const handleDelete = () => {
    if (!isEdit) {
      return;
    }

    setDeleting(true);
    void deleteTodo(todo.id)
      .then(() => {
        onOpenChange(false);
      })
      .finally(() => {
        setDeleting(false);
      });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {/* Everything stays visible: only the description gives way, down to its minimum height.
          On screens too short even for that the fields scroll between title and buttons. */}
      <DialogContent className="flex max-h-[90dvh] flex-col in-data-keyboard-open:max-h-full">
        <form
          className="flex min-h-0 flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            handleSave();
          }}
        >
          <DialogHeader>
            <DialogTitle>{isEdit ? 'Aufgabe bearbeiten' : 'Neue Aufgabe'}</DialogTitle>
          </DialogHeader>

          {/* The margin/padding pair keeps focus rings clear of the scroll clipping. */}
          <div data-slot="todo-fields" className="-m-1 flex min-h-0 flex-col gap-4 overflow-y-auto p-1">
            <Input
              className="shrink-0"
              placeholder="Titel…"
              value={title}
              onChange={(e) => {
                setTitle(e.target.value);
              }}
            />
            <TodoDescriptionField value={description} onChange={setDescription} notes={notes} />
            <div className="flex flex-wrap gap-x-2 gap-y-4">
              <DueDateField value={dueDate} onChange={setDueDate} />
              <div className="flex-1">
                <Label className="mb-1.5" htmlFor="todo-quadrant">
                  Spalte
                </Label>
                <Select
                  value={quadrant}
                  onValueChange={(v) => {
                    setQuadrant(v as TodoQuadrant);
                  }}
                >
                  <SelectTrigger id="todo-quadrant" className="w-full px-2">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {selectableColumns.map((c) => (
                      <SelectItem key={c.key} value={c.key} disabled={c.key === TODO_COLUMN.DO && doBlocked}>
                        {c.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <LinkedNotesField
              linkedNoteIds={linkedNoteIds}
              onAdd={(noteId) => {
                setLinkedNoteIds((prev) => (prev.includes(noteId) ? prev : [...prev, noteId]));
              }}
              onRemove={(noteId) => {
                setLinkedNoteIds((prev) => prev.filter((id) => id !== noteId));
              }}
              notes={notes}
            />
          </div>

          <DialogFooter className="flex-row gap-1.5 sm:gap-2">
            {isEdit && (
              <Button type="button" variant="destructive" size="sm" onClick={handleDelete} disabled={deleting}>
                {deleting ? <Loader2 className="animate-spin" /> : <Trash2 />}
                Löschen
              </Button>
            )}
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="ml-auto max-sm:px-1.5"
              onClick={() => {
                onOpenChange(false);
              }}
            >
              {CANCEL_LABEL}
            </Button>
            <Button type="submit" size="sm" className="max-sm:px-1.5" disabled={saving || title.trim() === ''}>
              {saving && <Loader2 className="animate-spin" />}
              {isEdit ? 'Speichern' : CREATE_LABEL}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
